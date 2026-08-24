const {
    CognitoIdentityProviderClient,
    ListUsersCommand } = require("@aws-sdk/client-cognito-identity-provider");
const rds = require("rds");
const cognitoClient = new CognitoIdentityProviderClient();

// ---------------------------------------------------------------------------
// Resolve SaaS identity (accountId, region) from the Lambda ARN
// ---------------------------------------------------------------------------
const resolveSaasIdentity = (arn) => {
    if (!arn || typeof arn !== "string") {
        throw new Error("[ERROR] Unable to resolve SaaS identity — ARN is missing or invalid");
    }

    const parts = arn.split(":");
    if (parts.length < 5 || parts[0] !== "arn" || parts[1] !== "aws") {
        throw new Error("[ERROR] Unable to resolve SaaS identity — unexpected ARN structure");
    }

    const region = parts[3];
    const accountId = parts[4];

    if (!region || !accountId) {
        throw new Error("[ERROR] Unable to resolve SaaS identity — region or accountId could not be extracted");
    }

    return { region, accountId };
};

// ---------------------------------------------------------------------------
// Fetch ALL users from Cognito user pool (paginated) and build a map by UserId attribute
// ---------------------------------------------------------------------------
const extractUserFromCognitoRecord = (user) => {
    const emailAttr = user.Attributes?.find(a => a.Name === "email");
    const userIdAttr = user.Attributes?.find(a => a.Name === "custom:UserId");

    let userId = null;
    if (userIdAttr?.Value) {
        try {
            userId = rds.decrypt(userIdAttr.Value) || null;
        } catch (err) {
            console.warn(`[seedSuperAdminRole] Failed to decrypt UserId for ${user.Username}: ${err.message}`);
        }
    }

    return {
        userId,
        cognitoUsername: user.Username,
        email: emailAttr?.Value ?? null,
        status: user.Enabled ? "ACTIVE" : "DEACTIVATED"
    };
};

const addUserToMap = (usersMap, extracted) => {
    const { userId, cognitoUsername, email, status } = extracted;
    if (!userId) return;

    if (!usersMap[userId]) {
        usersMap[userId] = [];
    }
    usersMap[userId].push({ cognitoUsername, email, status });
};

const fetchCognitoPage = async (paginationToken) => {
    const params = {
        UserPoolId: process.env.cognitoUserPoolId,
        Limit: 60
    };
    if (paginationToken) params.PaginationToken = paginationToken;

    const command = new ListUsersCommand(params);
    return cognitoClient.send(command);
};

const getAllCognitoUsersMap = async () => {
    const usersMap = {};
    let paginationToken;

    do {
        const response = await fetchCognitoPage(paginationToken);

        for (const user of response.Users || []) {
            const extracted = extractUserFromCognitoRecord(user);
            addUserToMap(usersMap, extracted);
        }

        paginationToken = response.PaginationToken;
    } while (paginationToken);

    const totalUsers = Object.values(usersMap).reduce((sum, arr) => sum + arr.length, 0);
    console.log(`[seedSuperAdminRole] Total Cognito users fetched: ${totalUsers}, Unique tenants: ${Object.keys(usersMap).length}`);
    return usersMap;
};

// ---------------------------------------------------------------------------
// Fetch customers deployed in the same SaaS layer
// ---------------------------------------------------------------------------
const getSaasCustomers = async (conDB, saasAccountId, saasRegion) => {
    const sql = `
        SELECT ocd.AWSCustomerID
        FROM OmniCustomerDetails ocd
        WHERE ocd.SaaSAccountID = ?
          AND ocd.SaaSAccountRegion = ?
          AND ocd.SaaSAccountID IS NOT NULL
          AND ocd.SaaSAccountRegion IS NOT NULL
    `;

    const result = await rds.getRecordFromRDS(conDB, sql, [saasAccountId, saasRegion]);
    return result || [];
};

// ---------------------------------------------------------------------------
// Ensure Super Admin role exists (is_system = 1)
// ---------------------------------------------------------------------------
const upsertSuperAdminRole = async (conDB) => {
    const roleName = "Super Admin";

    const existing = await rds.getRecordFromRDS(
        conDB,
        `SELECT id FROM Roles WHERE name = ?`,
        [roleName]
    );

    if (existing?.length > 0) {
        console.log(`[seedSuperAdminRole] Super Admin role already exists, id: ${existing[0].id}`);
        return existing[0].id;
    }

    const result = await rds.getRecordFromRDS(
        conDB,
        `INSERT INTO Roles (name, description, is_system, created_at, updated_at) VALUES (?, ?, 1, NOW(), NOW())`,
        [roleName, "System role with full access to all modules"]
    );

    console.log(`[seedSuperAdminRole] Super Admin role created, id: ${result.insertId}`);
    return result.insertId;
};

// ---------------------------------------------------------------------------
// Grant all OmniAdminPermissions to the role (READ + WRITE)
// ---------------------------------------------------------------------------
const seedRolePermissions = async (conDB, roleId) => {
    const permissions = await rds.getRecordFromRDS(
        conDB,
        `SELECT id FROM OmniAdminPermissions`,
        []
    );

    if (!permissions?.length) {
        console.warn("[seedSuperAdminRole] No permissions found in OmniAdminPermissions — skipping");
        return;
    }

    // Delete existing permissions for this role first
    await rds.getRecordFromRDS(
        conDB,
        `DELETE FROM Role_Permissions WHERE role_id = ?`,
        [roleId]
    );

    const rows = permissions.map(() => "(?, ?, ?, NOW())");
    const values = permissions.flatMap(perm => [roleId, perm.id, "WRITE"]);

    await rds.getRecordFromRDS(
        conDB,
        `INSERT INTO Role_Permissions (role_id, permission_id, permission_type, created_at) VALUES ${rows.join(", ")}`,
        values
    );

    console.log(`[seedSuperAdminRole] Seeded ${permissions.length} permission entries for Super Admin`);
};

// ---------------------------------------------------------------------------
// Migrate Cognito users into Admin_Users table for a specific tenant
// ---------------------------------------------------------------------------
const migrateUsers = async (conDB, cognitoUsers, roleId) => {
    let inserted = 0;
    let skipped = 0;

    for (const user of cognitoUsers) {
        if (!user.email) {
            console.warn(`[seedSuperAdminRole] Skipping user ${user.cognitoUsername} — no email`);
            skipped++;
            continue;
        }

        const result = await rds.getRecordFromRDS(
            conDB,
            `INSERT IGNORE INTO Admin_Users
                (cognito_username, email, role_id, status, created_at, updated_at)
             VALUES (?, ?, ?, ?, NOW(), NOW())`,
            [user.cognitoUsername, user.email, roleId, user.status]
        );

        if (result.affectedRows > 0) {
            inserted++;
        } else {
            skipped++;
        }
    }

    return { inserted, skipped };
};

// ---------------------------------------------------------------------------
// Process a single tenant: create role, seed permissions, migrate users
// ---------------------------------------------------------------------------
const processTenant = async (customerId, cognitoUsers) => {
    let conDB;
    try {
        conDB = await rds.createConnectionwithDB(customerId, false);

        if (conDB.message === "DB NOT FOUND IN SECRET MANAGER") {
            console.warn(`[seedSuperAdminRole] DB not found for tenant ${customerId}. Skipping.`);
            return { customerId, status: "skipped", reason: "db_not_found" };
        }

        // Upsert Super Admin role
        const roleId = await upsertSuperAdminRole(conDB);

        // Seed all permissions (READ + WRITE) to Super Admin role
        await seedRolePermissions(conDB, roleId);

        // Migrate Cognito users into Admin_Users
        const { inserted, skipped } = await migrateUsers(conDB, cognitoUsers, roleId);

        await rds.endConnection(conDB);

        console.log(`[seedSuperAdminRole] Tenant ${customerId}: roleId=${roleId}, inserted=${inserted}, skipped=${skipped}`);
        return { customerId, status: "success", roleId, inserted, skipped };

    } catch (error) {
        console.error(`[ERROR] Tenant ${customerId}: ${error.message}`);
        if (conDB) {
            await rds.endConnection(conDB);
        }
        return { customerId, status: "error", error: error.message };
    }
};

// ---------------------------------------------------------------------------
// Handler — triggered via API Gateway POST /admin/roles/seedadminusers
// ---------------------------------------------------------------------------
exports.handler = async (event, context, callback) => {
    console.log("[seedSuperAdminRole] Starting seed...");
    const response = rds.response;

    // Resolve SaaS identity from Lambda ARN
    const lambdaARN = context.invokedFunctionArn;
    const { region: saasRegion, accountId: saasAccountId } = resolveSaasIdentity(lambdaARN);
    console.log(`[seedSuperAdminRole] SaaS Identity => accountId: ${saasAccountId}, region: ${saasRegion}`);

    let omniDB;
    try {
        // Step 1 — Fetch all Cognito users and build map by UserId (tenant identifier)
        const cognitoUsersMap = await getAllCognitoUsersMap();

        // Step 2 — Fetch customers in this SaaS layer from omni DB
        omniDB = await rds.createConnectionwithDB("omningage", false);
        const saasCustomers = await getSaasCustomers(omniDB, saasAccountId, saasRegion);
        await rds.endConnection(omniDB);
        omniDB = null;

        console.log(`[seedSuperAdminRole] Found ${saasCustomers.length} customer(s) in this SaaS layer.`);

        if (saasCustomers.length === 0) {
            console.warn("[seedSuperAdminRole] No customers found. Exiting.");
            response.statusCode = 200;
            response.body = JSON.stringify({ message: "No customers found in this SaaS layer." });
            callback(null, response);
            return;
        }

        // Step 3 — Process each tenant
        const results = [];
        for (const customer of saasCustomers) {
            const customerId = customer.AWSCustomerID;
            const tenantUsers = cognitoUsersMap[customerId] || [];

            if (tenantUsers.length === 0) {
                console.log(`[seedSuperAdminRole] Tenant ${customerId}: No Cognito users mapped. Skipping user migration but still seeding role.`);
            }

            const result = await processTenant(customerId, tenantUsers);
            results.push(result);
        }

        // Summary
        const succeeded = results.filter(r => r.status === "success").length;
        const failed = results.filter(r => r.status === "error").length;
        const skippedTenants = results.filter(r => r.status === "skipped").length;

        console.log(`[seedSuperAdminRole] Completed. Success: ${succeeded}, Failed: ${failed}, Skipped: ${skippedTenants}`);

        response.statusCode = 200;
        response.body = JSON.stringify({
            message: "Seed completed successfully",
            totalCustomers: saasCustomers.length,
            succeeded,
            failed,
            skippedTenants,
            results
        });
        callback(null, response);

    } catch (error) {
        console.error("[seedSuperAdminRole] Fatal error:", error.message, error.stack);
        if (omniDB) {
            await rds.endConnection(omniDB);
        }
        response.statusCode = 500;
        response.body = JSON.stringify({ message: "Internal server error", error: error.message });
        callback(null, response);
    }
};

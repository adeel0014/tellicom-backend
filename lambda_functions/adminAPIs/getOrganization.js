const rds = require("rds");

const createOrgObject = (orgData, defaultEmailId) => ({
  Id: orgData.Id,
  Name: orgData.Name,
  Description: orgData.Description,
  BillingAddress: orgData.BillingAddress,
  EmailAddress: orgData.EmailAddress,
  CreatedBy: orgData.CreatedBy,
  EnableOutboundEmail: orgData.EnableOutboundEmail,
  OutboundEmailId: defaultEmailId,
  AzureAppId: orgData.AzureAppId,
  DDI: [],
  Emails: [],
  WhatsAppConfigs: [],
  FacebookConfigs: [],
  OutboundSMSConfigs: []
});

const fetchOrganizations = async (conDB) => {
  try {
    const sql = `Select Id, Name, Description, BillingAddress, EmailAddress, CreatedBy,EnableOutboundEmail, AzureAppId from Organization`;
    const defaultEmailSql = `Select Id,OrgId from Organization_Email where OrgId = ? and DefaultEmail = 1`;

    const orgData = await rds.getRecordFromRDS(conDB, sql);
    console.log({ getOrgData: orgData });
    console.log("org length", orgData.length);

    const organizations = [];
    for (const item of orgData) {
      console.log(item);
      const defaultEmail = await rds.getRecordFromRDS(conDB, defaultEmailSql, [item.Id]);
      console.log({ getDefaultEmail: defaultEmail });
      const defaultEmailId = defaultEmail.length > 0 ? defaultEmail[0].Id : null;
      organizations.push(createOrgObject(item, defaultEmailId));
    }
    return organizations;
  } catch (error) {
    console.error("Error fetching organizations:", error);
    throw error;
  }
};

const fetchAndTransformWhatsapp = async (conDB) => {
  try {
    const sql = `SELECT * FROM Organization_Whatsapp`;
    const data = await rds.getRecordFromRDS(conDB, sql);
    console.log({ getOrgWhatsapp: data });
    return data.map(item => ({
      Id: item.Id,
      OrgId: item.OrgId,
      WhatsappToNumber: item.WhatsappToNumber,
      WhatsappContactFlowId: item.ContactFlowId,
      WhatsappApiKey: item.API_Key
    }));
  } catch (error) {
    console.error("Error fetching WhatsApp configurations:", error);
    throw error;
  }
};

const fetchAndTransformFacebook = async (conDB) => {
  try {
    const sql = `SELECT * FROM Organization_Facebook`;
    const data = await rds.getRecordFromRDS(conDB, sql);
    console.log({ getOrgFacebook: data });
    return data.map(item => ({
      Id: item.Id,
      OrgId: item.OrgId,
      PageAccessToken: item.FacebookPageAccessToken,
      FacebookContactFlowId: item.ContactFlowId,
      FacebookPageId: item.FacebookPageId
    }));
  } catch (error) {
    console.error("Error fetching Facebook configurations:", error);
    throw error;
  }
};

const fetchAndTransformSms = async (conDB) => {
  try {
    const sql = `SELECT * FROM Organization_SMS`;
    const data = await rds.getRecordFromRDS(conDB, sql);
    console.log({ getOrgSms: data });
    return data.map(item => ({
      Id: item.Id,
      OrgId: item.OrgId,
      AuthToken: item.AuthToken,
      SID: item.SID,
      FromNumber: item.FromNumber
    }));
  } catch (error) {
    console.error("Error fetching SMS configurations:", error);
    throw error;
  }
};

const fetchAndTransformDDI = async (conDB) => {
  try {
    const sql = `Select Id, OrgId, DDI_Domains from OrgnizationDDIs`;
    const data = await rds.getRecordFromRDS(conDB, sql);
    console.log(data);
    return data.map(item => ({
      Id: item.Id,
      OrgId: item.OrgId,
      DDI: item.DDI_Domains
    }));
  } catch (error) {
    console.error("Error fetching DDI configurations:", error);
    throw error;
  }
};

const fetchAndTransformEmail = async (conDB) => {
  try {
    const sql = `Select Id,OrgId,ImapHostName,SmtpHostName,ImapPort,SmtpPort,UserName,DefaultEmail,TLS,EmailContactFlowId,
  TenantId,ClientId,ClientSecret,ServiceProvider from Organization_Email`;
    const data = await rds.getRecordFromRDS(conDB, sql);
    console.log({ getEmail: data });
    return data.map(item => ({
      Id: item.Id,
      OrgId: item.OrgId,
      ImapHostName: item.ImapHostName,
      SmtpHostName: item.SmtpHostName,
      ImapPort: item.ImapPort,
      SmtpPort: item.SmtpPort,
      userName: item.UserName,
      DefaultEmail: item.DefaultEmail,
      TLS: item.TLS,
      contactflowid: item.EmailContactFlowId,
      serviceProvider: item.ServiceProvider,
      TenantId: item.TenantId,
      ClientId: item.ClientId,
      ClientSecret: item.ClientSecret
    }));
  } catch (error) {
    console.error("Error fetching email configurations:", error);
    throw error;
  }
};

const associateConfigsToOrgs = (organizations, configs, configKey) => {
  try {
    for (const org of organizations) {
      for (const config of configs) {
        if (org.Id == config.OrgId) {
          org[configKey].push(config);
        }
      }
    }
  } catch (error) {
    console.error("Error associating configs to organizations:", error);
    throw error;
  }
};

const buildOrganizationData = async (conDB) => {
  try {
    const organizations = await fetchOrganizations(conDB);

    const whatsappConfigs = await fetchAndTransformWhatsapp(conDB);
    associateConfigsToOrgs(organizations, whatsappConfigs, 'WhatsAppConfigs');

    const facebookConfigs = await fetchAndTransformFacebook(conDB);
    associateConfigsToOrgs(organizations, facebookConfigs, 'FacebookConfigs');

    const smsConfigs = await fetchAndTransformSms(conDB);
    associateConfigsToOrgs(organizations, smsConfigs, 'OutboundSMSConfigs');

    const ddiConfigs = await fetchAndTransformDDI(conDB);
    associateConfigsToOrgs(organizations, ddiConfigs, 'DDI');

    const emailConfigs = await fetchAndTransformEmail(conDB);
    associateConfigsToOrgs(organizations, emailConfigs, 'Emails');

    return organizations;

  } catch (error) {
    console.error("Error building organization data:", error);
    throw error;
  }
};

exports.handler = async (event, context, callback) => {
  console.log("Event:", event);
  const UserId = event.headers.userid || event.headers.Userid;
  let org = [];
  let conDB;

  try {
    conDB = await rds.createConnectionwithDB(UserId, true);
    org = await buildOrganizationData(conDB);
    await rds.endConnection(conDB);
    callback(null, {
      status: 200,
      body: org
    });
  } catch (err) {
    console.log("Error in getOrganization lambda", err);
    if (conDB) {
      await rds.endConnection(conDB);
    }
    context.fail(
      JSON.stringify({
        status: err.status || 501,
        message: err.message || "Internal server error",
        Id: null,
        body: err,
      })
    );
  }
};

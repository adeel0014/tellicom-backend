const rds = require("rds");
const Joi = require("rds/node_modules/joi");
const { S3Client, GetObjectCommand, ListObjectsV2Command } = require("@aws-sdk/client-s3");
const { ConnectClient, DescribeContactEvaluationCommand } = require("@aws-sdk/client-connect");

// ---------------------------------------------------------------------------
// Module-level client cache — reused across warm Lambda invocations
// ---------------------------------------------------------------------------
let s3Client;
let s3TokenExpirationTime;
let connectClient;
let connectTokenExpirationTime;

const isTokenExpired = (expirationTime) => {
    if (!expirationTime) return true;
    const bufferTime = 2 * 60 * 1000; // 2-min buffer before actual expiry
    return Date.now() >= expirationTime - bufferTime;
};

const getS3Client = async (userId) => {
    if (s3Client && !isTokenExpired(s3TokenExpirationTime)) return s3Client;
    try {
        const stsResponse = await rds.getTokenForCrossRoleAccount(userId, undefined, 3600);
        if (stsResponse?.stsResp) {
            const { stsResp } = stsResponse;
            s3TokenExpirationTime = stsResp.Credentials.Expiration
                ? new Date(stsResp.Credentials.Expiration).getTime()
                : Date.now() + 60 * 60 * 1000;
            s3Client = new S3Client({
                region: stsResponse.Region,
                credentials: {
                    accessKeyId:     stsResp.Credentials.AccessKeyId,
                    secretAccessKey: stsResp.Credentials.SecretAccessKey,
                    sessionToken:    stsResp.Credentials.SessionToken
                }
            });
        } else {
            s3Client = new S3Client({ region: stsResponse?.Region });
            s3TokenExpirationTime = Date.now() + 60 * 60 * 1000;
        }
        return s3Client;
    } catch (err) {
        console.error("[getContactEvaluationDetail] Error initializing S3Client:", err.message);
        s3Client = null;
        s3TokenExpirationTime = null;
        throw err;
    }
};

const getConnectClient = async (userId) => {
    if (connectClient && !isTokenExpired(connectTokenExpirationTime)) return connectClient;
    try {
        const stsResponse = await rds.getTokenForCrossRoleAccount(userId, undefined, 3600);
        if (stsResponse?.stsResp) {
            const { stsResp } = stsResponse;
            connectTokenExpirationTime = stsResp.Credentials.Expiration
                ? new Date(stsResp.Credentials.Expiration).getTime()
                : Date.now() + 60 * 60 * 1000;
            connectClient = new ConnectClient({
                region:      stsResponse.Region,
                maxAttempts: 3,
                credentials: {
                    accessKeyId:     stsResp.Credentials.AccessKeyId,
                    secretAccessKey: stsResp.Credentials.SecretAccessKey,
                    sessionToken:    stsResp.Credentials.SessionToken
                }
            });
        } else {
            connectClient = new ConnectClient({ region: stsResponse?.Region, maxAttempts: 3 });
            connectTokenExpirationTime = Date.now() + 60 * 60 * 1000;
        }
        return connectClient;
    } catch (err) {
        console.error("[getContactEvaluationDetail] Error initializing ConnectClient:", err.message);
        connectClient = null;
        connectTokenExpirationTime = null;
        throw err;
    }
};

const REDIS_TTL_SECONDS      = 7 * 24 * 60 * 60; // 7 days

const VALIDATION_SCHEMA = Joi.object({
    contactId:    Joi.string().required(),
    evaluationId: Joi.string().required(),
}).unknown(true);

// ---------------------------------------------------------------------------
// Load instance config from Secret Manager + DB once per warm invocation
// ---------------------------------------------------------------------------
let instanceConfig = null;

const getInstanceConfig = async (userId) => {
    if (instanceConfig) return instanceConfig;
    try {
        // Same pattern as downloadTranscript.js initializeServices
        const getTokenData = await rds.getTokenForCrossRoleAccount(userId, undefined, 1200);
        const { SecretData } = getTokenData;

        instanceConfig = {
            connectInstanceId:    SecretData?.ConnectInstanceId    ?? null,
            connectInstanceAlias: SecretData?.ConnectInstanceAlias ?? null,
            s3BucketName:         SecretData?.S3BucketName         ?? null,
        };
        console.log("[getContactEvaluationDetail] instanceConfig loaded:", {
            connectInstanceId:    instanceConfig.connectInstanceId,
            connectInstanceAlias: instanceConfig.connectInstanceAlias,
            s3BucketName:         instanceConfig.s3BucketName
        });
        return instanceConfig;
    } catch (err) {
        console.error("[getContactEvaluationDetail] Error loading instanceConfig:", err.message);
        instanceConfig = {
            connectInstanceId:    null,
            connectInstanceAlias: null,
            s3BucketName:         null,
        };
        return instanceConfig;
    }
};

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------
exports.handler = async (event, _context, callback) => {
    let conDB;
    let redisClient;
    try {
        const userId = event.headers.userid || event.headers.Userid;
        const queryParams = typeof event.body === "string" ? JSON.parse(event.body) : (event.body || {});

        const { error, value } = VALIDATION_SCHEMA.validate(queryParams);
        if (error) {
            console.warn("[getContactEvaluationDetail] Validation failed:", JSON.stringify(error.details));
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or headers provided.", error.details);
        }

        if (!userId) {
            console.warn("[getContactEvaluationDetail] Missing userId in headers");
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or headers provided.");
        }

        const { contactId, evaluationId } = value;
        const redisKey = `${evaluationId}_EvaluationDetail`;

        // Load instance config from Secret Manager
        const config = await getInstanceConfig(userId);

        redisClient = await rds.getCacheConnection(process.env.CACHE_URL);
        const cachedData = await redisClient.get(redisKey);
        if (cachedData) {
            console.log("[getContactEvaluationDetail] Redis HIT — key:", redisKey);
            await redisClient.quit();
            return rds.apiSuccessResponse(callback, rds.apiResponseTypes.INFORMATION, rds.apiResponseCodes.OK_200, "Contact evaluation detail fetched successfully.", JSON.parse(cachedData));
        }

        console.log("[getContactEvaluationDetail] Redis MISS — evaluationId:", evaluationId);

        conDB = await rds.createConnectionwithDB(userId, true);
        const result = await fetchAndPersistEvaluation(contactId, evaluationId, userId, conDB, config);

        if (result && redisClient) {
            await redisClient.set(redisKey, JSON.stringify(result));
            await redisClient.expire(redisKey, REDIS_TTL_SECONDS);
            await redisClient.quit();
        } else if (redisClient) {
            await redisClient.quit();
        }

        await rds.endConnection(conDB);

        return rds.apiSuccessResponse(
            callback,
            rds.apiResponseTypes.INFORMATION,
            rds.apiResponseCodes.OK_200,
            result ? "Contact evaluation detail fetched successfully." : "No evaluation found for the given evaluationId.",
            result
        );
    } catch (err) {
        console.error("[getContactEvaluationDetail] Unhandled error:", { message: err.message, stack: err.stack, body: event.body });
        if (conDB) await rds.endConnection(conDB);
        if(redisClient) await redisClient.quit();
        return rds.apiErrorResponse(callback, rds.apiResponseTypes.EXCEPTION, rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500, "Internal server error.");
    } 
};

// ---------------------------------------------------------------------------
// Core orchestration
// ---------------------------------------------------------------------------
const fetchAndPersistEvaluation = async (contactId, evaluationId, userId, conDB, config) => {
    try {
        const s3Data = await getEvaluationFromS3(evaluationId, userId, config);
        if (s3Data) {
            console.log("[getContactEvaluationDetail] S3 HIT — evaluationId:", evaluationId);
            const normalized = normalizeFromS3(s3Data);
            await saveNormalizedToDB(normalized, conDB);
            return buildResponse(normalized);
        }

        console.log("[getContactEvaluationDetail] S3 MISS — falling back to Connect API, evaluationId:", evaluationId);
        const connectData = await getEvaluationFromConnect(evaluationId, userId, config);
        if (connectData) {
            console.log("[getContactEvaluationDetail] Connect API HIT — evaluationId:", evaluationId);
            const normalized = normalizeFromConnect(connectData, contactId);
            await saveNormalizedToDB(normalized, conDB);
            return buildResponse(normalized);
        }

        console.log("[getContactEvaluationDetail] No data found in S3 or Connect API — evaluationId:", evaluationId);
        return null;
    } catch (err) {
        console.error("[getContactEvaluationDetail] Error in fetchAndPersistEvaluation:", { message: err.message, contactId, evaluationId });
        throw err;
    }
};

// ---------------------------------------------------------------------------
// S3 — key-name match
// ---------------------------------------------------------------------------
const getEvaluationFromS3 = async (evaluationId, userId, config) => {
    try {
        const s3BucketName = config?.s3BucketName;
        const connectInstanceAlias = config?.connectInstanceAlias;

        if (!s3BucketName) {
            console.warn("[getContactEvaluationDetail] S3BucketName not available — skipping S3");
            return null;
        }
        const prefix = `connect/${connectInstanceAlias}/ContactEvaluations/`;
        const matchingKey = await findS3KeyByEvaluationId(prefix, evaluationId, userId, s3BucketName);
        if (!matchingKey) return null;

        const s3 = await getS3Client(userId);
        const { Body } = await s3.send(new GetObjectCommand({ Bucket: s3BucketName, Key: matchingKey }));
        const raw = await streamToString(Body);
        if (!raw) {
            console.warn("[getContactEvaluationDetail] S3 file body empty — key:", matchingKey);
            return null;
        }
        return JSON.parse(raw);
    } catch (err) {
        console.warn("[getContactEvaluationDetail] S3 fetch error — evaluationId:", evaluationId, "error:", err.message);
        return null;
    }
};

const findS3KeyByEvaluationId = async (prefix, evaluationId, userId, s3BucketName) => {
    let continuationToken;
    const s3 = await getS3Client(userId);
    const matchedKeys = [];
    do {
        const listResp = await s3.send(new ListObjectsV2Command({
            Bucket: s3BucketName, Prefix: prefix,
            ContinuationToken: continuationToken, MaxKeys: 1000
        }));
        const keys = (listResp.Contents || [])
            .filter(o => o.Key?.endsWith(".json") && o.Key.includes(evaluationId))
            .map(o => ({ key: o.Key, lastModified: o.LastModified }));
        matchedKeys.push(...keys);
        continuationToken = listResp.IsTruncated ? listResp.NextContinuationToken : undefined;
    } while (continuationToken);

    if (!matchedKeys.length) return null;
    // multiple files can exist (resubmissions) — pick the latest
    matchedKeys.sort((a, b) => b.lastModified - a.lastModified);
    return matchedKeys[0].key;
};

// ---------------------------------------------------------------------------
// Connect API — DescribeContactEvaluation
// ---------------------------------------------------------------------------
const getEvaluationFromConnect = async (evaluationId, userId, config) => {
    try {
        const connectInstanceId = config?.connectInstanceId;
        if (!connectInstanceId) {
            console.warn("[getContactEvaluationDetail] ConnectInstanceId not available — skipping Connect API");
            return null;
        }
        const connect  = await getConnectClient(userId);
        const response = await connect.send(new DescribeContactEvaluationCommand({ InstanceId: connectInstanceId, EvaluationId: evaluationId }));
        const evaluation = response?.Evaluation;
        if (!evaluation) return null;
        return response;
    } catch (err) {
        console.warn("[getContactEvaluationDetail] Connect API error — evaluationId:", evaluationId, "error:", err.message);
        return null;
    }
};

// ---------------------------------------------------------------------------
// Normalizers
// ---------------------------------------------------------------------------
const buildS3SectionMap = (sections, questionsBySectionId, evaluationFormId, evaluationDate) => {
    const sectionMap = new Map();
    for (const section of sections) {
        sectionMap.set(section.sectionRefId, {
            sectionId:       section.sectionRefId,
            sectionTitle:    section.sectionTitle ?? null,
            avgScore:        section.score?.percentage ?? null,
            parentRefId:     section.parentSectionRefId ?? null,
            evaluationFormId,
            evaluationDate,
            questions:       questionsBySectionId.get(section.sectionRefId) || [],
            subSections:     []
        });
    }
    return sectionMap;
};

const buildS3SectionTree = (sectionMap) => {
    const topLevelSections = [];
    for (const section of sectionMap.values()) {
        const parent = section.parentRefId ? sectionMap.get(section.parentRefId) : null;
        if (parent) {
            parent.subSections.push(section);
        } else {
            topLevelSections.push(section);
        }
    }
    return topLevelSections;
};

const normalizeFromS3 = (s3Data) => {
    const meta             = s3Data?.metadata || {};
    const evaluationFormId = meta.evaluationDefinitionId    ?? null;
    const evaluationDate   = meta.evaluationSubmitTimestamp ?? null;

    const questionsBySectionId = new Map();
    for (const q of s3Data.questions || []) {
        if (!questionsBySectionId.has(q.sectionRefId)) questionsBySectionId.set(q.sectionRefId, []);
        const { answerText, answerRefIds } = extractAnswerFields(q);
        questionsBySectionId.get(q.sectionRefId).push({
            questionId:      q.questionRefId,
            sectionId:       q.sectionRefId,
            questionText:    q.questionText ?? null,
            questionType:    q.questionType ?? null,
            answerText,
            answerRefIds,
            percentage:      q.score?.notApplicable ? null : (q.score?.percentage ?? null),
            evaluationFormId,
            evaluationDate
        });
    }

    const sectionMap       = buildS3SectionMap(s3Data.sections || [], questionsBySectionId, evaluationFormId, evaluationDate);
    const topLevelSections = buildS3SectionTree(sectionMap);

    return {
        evaluationId:            s3Data.evaluationId,
        evaluationFormId,
        agentId:                 meta.agentId                   ?? null,
        contactId:               meta.contactId                 ?? null,
        autoEvaluated:           meta.evaluationSource === "ASSISTED_BY_AUTOMATION" ? 2 : (meta.autoEvaluated ?? null),
        formTitle:               meta.evaluationDefinitionTitle ?? null,
        automaticFail:           meta.score?.automaticFail      ?? false,
        evaluationScore:         meta.score?.percentage != null ? parseFloat(meta.score.percentage) : null,
        performedBy:             meta.evaluator                 ?? null,
        createdBy:               meta.creator                   ?? null,
        evaluationStartTime:     meta.evaluationStartTimestamp  ?? null,
        evaluationPerformedDate: evaluationDate,
        sections:                topLevelSections
    };
};

const normalizeFromConnect = (connectResponse, contactId) => {
    const evaluation     = connectResponse.Evaluation     || {};
    const evaluationForm = connectResponse.EvaluationForm || {};
    const meta           = evaluation.Metadata            || {};
    const answers        = evaluation.Answers             || {};
    const scores         = evaluation.Scores              || {};

    const evaluationId     = evaluation.EvaluationId         ?? null;
    const evaluationFormId = evaluationForm.EvaluationFormId ?? null;
    const evaluationDate   = evaluation.LastModifiedTime      ?? null;

    const sections = (evaluationForm.Items || []).map(item =>
        normalizeSection(item.Section || {}, evaluationFormId, evaluationDate, answers, scores, null)
    );

    return {
        evaluationId,
        evaluationFormId,
        agentId:                 meta.ContactAgentId       ?? null,
        contactId:               contactId ?? meta.ContactId ?? null,
        autoEvaluated:           null,
        formTitle:               evaluationForm.Title      ?? null,
        automaticFail:           meta.Score?.AutomaticFail ?? false,
        evaluationScore:         meta.Score?.Percentage != null ? parseFloat(meta.Score.Percentage) : null,
        performedBy:             null,
        createdBy:               null,
        evaluationStartTime:     evaluation.CreatedTime    ?? null,
        evaluationPerformedDate: evaluationDate,
        sections
    };
};

const normalizeSection = (section, evaluationFormId, evaluationDate, answers, scores, parentRefId) => {
    const sectionId    = section.RefId ?? null;
    const sectionScore = scores[sectionId];
    let avgScore;
    if (sectionScore?.NotApplicable) {
        avgScore = null;
    } else if (sectionScore?.Percentage != null) {
        avgScore = parseFloat(sectionScore.Percentage);
    } else {
        avgScore = null;
    }

    const questions   = [];
    const subSections = [];
    for (const item of section.Items || []) {
        if (item.Question) {
            questions.push(normalizeQuestion(item.Question, sectionId, evaluationFormId, evaluationDate, answers, scores));
        } else if (item.Section) {
            subSections.push(normalizeSection(item.Section, evaluationFormId, evaluationDate, answers, scores, sectionId));
        }
    }

    return { sectionId, sectionTitle: section.Title ?? null, avgScore, parentRefId, evaluationFormId, evaluationDate, questions, subSections };
};

const normalizeQuestion = (question, sectionId, evaluationFormId, evaluationDate, answers, scores) => {
    const questionId   = question.RefId        ?? null;
    const questionType = question.QuestionType ?? null;
    const answerObj    = answers[questionId]   || {};
    const scoreObj     = scores[questionId]    || {};
    const value        = answerObj.Value       || {};

    let percentage;
    if (scoreObj.NotApplicable) {
        percentage = null;
    } else if (scoreObj.Percentage != null) {
        percentage = parseFloat(scoreObj.Percentage);
    } else {
        percentage = null;
    }

    let answerText   = '';
    let answerRefIds = null;

    if (value.StringValue != null) {
        answerText = value.StringValue;
        if (questionType === "SINGLESELECT") {
            const options = question.QuestionTypeProperties?.SingleSelect?.Options || [];
            const matched = options.find(o => o.Text === value.StringValue);
            answerRefIds  = matched?.RefId ?? null;
        }
    } else if (value.NumericValue != null) {
        answerText = String(value.NumericValue);
    }

    return { questionId, sectionId, questionText: question.Title ?? null, questionType, answerText, answerRefIds, percentage, evaluationFormId, evaluationDate };
};

// ---------------------------------------------------------------------------
// Shared DB save — column names aligned with populateEvaluationStats.js
// ---------------------------------------------------------------------------
const saveNormalizedToDB = async (normalized, conDB) => {
    try {
        let channel = null;
        if (normalized.contactId) {
            const channelResult = await rds.getRecordFromRDS(conDB,
                `SELECT ContactChannel FROM Reporting_Call_Detail WHERE ContactId = ? LIMIT 1`,
                [normalized.contactId]);
            channel = channelResult?.[0]?.ContactChannel || null;
        }

        await rds.getRecordFromRDS(conDB,
            `INSERT INTO Evaluations (
                EvaluationId, EvaluationFormId, AgentId, ContactId, AutoEvaluated,
                FormTitle, AutomaticFail, EvaluationPerformedDate, EvaluationScore,
                PerformedBy, Channel, EvaluationStartTime, CreatedBy
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE
                EvaluationFormId        = VALUES(EvaluationFormId),
                AgentId                 = VALUES(AgentId),
                AutoEvaluated           = IF(VALUES(AutoEvaluated) IS NOT NULL, VALUES(AutoEvaluated), AutoEvaluated),
                FormTitle               = VALUES(FormTitle),
                AutomaticFail           = IF(VALUES(AutomaticFail) IS NOT NULL, VALUES(AutomaticFail), AutomaticFail),
                EvaluationPerformedDate = VALUES(EvaluationPerformedDate),
                EvaluationScore         = VALUES(EvaluationScore),
                PerformedBy             = IF(VALUES(PerformedBy) IS NOT NULL, VALUES(PerformedBy), PerformedBy),
                Channel                 = VALUES(Channel),
                EvaluationStartTime     = VALUES(EvaluationStartTime),
                CreatedBy               = IF(VALUES(CreatedBy) IS NOT NULL, VALUES(CreatedBy), CreatedBy)`,
            [
                normalized.evaluationId,   normalized.evaluationFormId, normalized.agentId,
                normalized.contactId,      normalized.autoEvaluated,    normalized.formTitle,
                normalized.automaticFail,  normalized.evaluationPerformedDate, normalized.evaluationScore,
                normalized.performedBy,    channel, normalized.evaluationStartTime, normalized.createdBy
            ]
        );

        for (const section of normalized.sections || []) {
            await upsertSection(section, normalized.evaluationId, conDB);
        }
    } catch (err) {
        console.error("[getContactEvaluationDetail] saveNormalizedToDB failed:", { message: err.message, evaluationId: normalized.evaluationId });
        throw err;
    }
};

// Uses same column names as populateEvaluationStats: ParentRefId (not parent_section_id)
const upsertSection = async (section, evaluationId, conDB) => {
    await rds.getRecordFromRDS(conDB,
        `INSERT INTO Evaluation_Sections (
            evaluation_id, section_id, evaluation_form_id, title,
            avg_score, evaluation_date, ParentRefId
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
            title           = VALUES(title),
            avg_score       = VALUES(avg_score),
            evaluation_date = VALUES(evaluation_date),
            ParentRefId     = VALUES(ParentRefId)`,
        [
            evaluationId,
            section.sectionId,
            section.evaluationFormId ?? null,
            section.sectionTitle,
            section.avgScore ?? null,
            section.evaluationDate ?? null,
            section.parentRefId ?? null
        ]
    );

    for (const q of section.questions || []) {
        await upsertQuestion(q, evaluationId, conDB);
    }
    for (const sub of section.subSections || []) {
        await upsertSection(sub, evaluationId, conDB);
    }
};

// Note: `score` column (calculated score) is not set here — owned by populateEvaluationStats.js
const upsertQuestion = async (q, evaluationId, conDB) => {
    await rds.getRecordFromRDS(conDB,
        `INSERT INTO Evaluation_Questions (
            evaluation_id, question_id, section_id, evaluation_form_id,
            question_text, answer_text, percentage, evaluation_date, answer_ref_ids
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
            question_text   = VALUES(question_text),
            answer_text     = VALUES(answer_text),
            percentage      = VALUES(percentage),
            evaluation_date = VALUES(evaluation_date),
            answer_ref_ids  = VALUES(answer_ref_ids)`,
        [
            evaluationId,
            q.questionId,
            q.sectionId,
            q.evaluationFormId ?? null,
            q.questionText,
            q.answerText ?? '',
            q.percentage ?? null,
            q.evaluationDate ?? null,
            q.answerRefIds
        ]
    );
};

// ---------------------------------------------------------------------------
// Response builder
// ---------------------------------------------------------------------------
const buildResponse = (normalized) => {
    const mapSection = (section) => ({
        sectionId:    section.sectionId,
        sectionTitle: section.sectionTitle ?? null,
        avgScore:     section.avgScore     ?? null,
        parentRefId:  section.parentRefId  ?? null,
        questions: (section.questions || []).map(q => ({
            questionId:   q.questionId,
            questionText: q.questionText  ?? null,
            questionType: q.questionType  ?? null,
            answerText:   q.answerText    ?? null,
            answerRefIds: q.answerRefIds  ?? null,
            percentage:   q.percentage    ?? null
        })),
        subSections: (section.subSections || []).map(mapSection)
    });

    return {
        evaluationId:            normalized.evaluationId,
        evaluationFormId:        normalized.evaluationFormId        ?? null,
        formTitle:               normalized.formTitle               ?? null,
        evaluationScore:         normalized.evaluationScore         ?? null,
        performedBy:             normalized.performedBy             ?? null,
        createdBy:               normalized.createdBy               ?? null,
        evaluationStartTime:     normalized.evaluationStartTime     ?? null,
        evaluationPerformedDate: normalized.evaluationPerformedDate ?? null,
        sections: (normalized.sections || []).map(mapSection)
    };
};

// ---------------------------------------------------------------------------
// Answer extraction helper (S3 path only)
// ---------------------------------------------------------------------------
const extractAnswerFields = (q) => {
    const answer = q?.answer;

    if (q.questionType === "TEXT" || q.questionType === "NUMERIC" || q.questionType === "DATETIME") {
        return { answerText: answer?.value != null ? String(answer.value) : '', answerRefIds: null };
    }

    if (q.questionType === "MULTISELECT") {
        if (!Array.isArray(answer?.values)) return { answerText: '', answerRefIds: null };
        const selectedValues = answer.values.filter(v => v.selected === true);
        if (!selectedValues.length) return { answerText: '', answerRefIds: null };
        return {
            answerText:   JSON.stringify(selectedValues.map(v => v.valueText  ?? null).filter(Boolean)),
            answerRefIds: JSON.stringify(selectedValues.map(v => v.valueRefId ?? null).filter(Boolean))
        };
    }

    // SINGLESELECT and fallback
    if (Array.isArray(answer?.values)) {
        const selected = answer.values.find(v => v.selected === true && v.valueRefId != null);
        return { answerText: selected?.valueText ?? '', answerRefIds: selected?.valueRefId ?? null };
    }

    return { answerText: '', answerRefIds: null };
};

// ---------------------------------------------------------------------------
// Utility
// ---------------------------------------------------------------------------
const streamToString = (stream) =>
    new Promise((resolve, reject) => {
        const chunks = [];
        stream.on("data",  chunk => chunks.push(chunk));
        stream.on("end",   ()    => resolve(Buffer.concat(chunks).toString("utf-8")));
        stream.on("error", reject);
    });

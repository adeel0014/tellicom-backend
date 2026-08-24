const { S3Client, GetObjectCommand } = require("@aws-sdk/client-s3");
const { ConnectClient, DescribeEvaluationFormCommand } = require("@aws-sdk/client-connect");
const redis = require("rds/node_modules/redis");
const rds = require("rds");
const s3Client = new S3Client();
const connectClient = new ConnectClient();
let conDB;

exports.handler = async (event) => {
    try {
        for (const record of event.Records) {
            const body = typeof record.body === "string" ? JSON.parse(record.body) : record.body;
            if (!Array.isArray(body.Records)) {
                console.warn("No Records array found:", body);
                continue;
            }

            for (const s3Record of body.Records) {
                const { bucket, key } = getS3ObjectDetails(s3Record);
                if (!key.includes("ContactEvaluations/")) continue;

                const s3Data = await getS3FileContent(bucket, key);

                const dbCreds = await rds.getSecret(process.env.secretName);
                conDB = await rds.createConnectionwithDB(JSON.parse(dbCreds));

                const formData = await getEvaluationFormWithCache(
                    s3Data.metadata?.instanceId,
                    s3Data.metadata?.evaluationDefinitionId,
                    s3Data.metadata?.evaluationDefinitionVersion,
                    dbCreds
                );

                await processEvaluationFormData(s3Data);
                await processSectionsAndQuestionsData(s3Data, formData);
                await rds.endConnection(conDB);

                return { statusCode: 200, message: "Agent evaluation stats fetched successfully!" };
            }
        }
    } catch (error) {
        if (conDB) await rds.endConnection(conDB);
        console.error("Error while inserting evaluation data:", error);
        return { statusCode: 500, message: "Internal Server Error" };
    }
};

const getS3ObjectDetails = (record) => {
    try {
        const bucket = record?.s3?.bucket?.name;
        const key = decodeURIComponent(record?.s3?.object?.key || "");
        if (!bucket || !key) throw new Error("Invalid S3 Record");
        return { bucket, key };
    } catch (error) {
        console.error("Error while extracting S3 details:", { error, record });
        throw error;
    }
};

const getS3FileContent = async (bucket, key) => {
    try {
        const command = new GetObjectCommand({ Bucket: bucket, Key: key });
        const { Body } = await s3Client.send(command);
        return JSON.parse(await streamToString(Body));
    } catch (error) {
        console.error("Error while getting object from S3:", { error, bucket, key });
        throw error;
    }
};

const streamToString = (stream) => {
    return new Promise((resolve, reject) => {
        const chunks = [];
        stream.on("data", (chunk) => chunks.push(chunk));
        stream.on("end", () => resolve(Buffer.concat(chunks).toString("utf-8")));
        stream.on("error", reject);
    });
};

async function processEvaluationFormData(s3Data) {
    try {
        const metadata = s3Data?.metadata || {};
        metadata.autoEvaluated = metadata.evaluationSource === 'ASSISTED_BY_AUTOMATION' ? 2 : metadata.autoEvaluated;

        let channel = null;
        if (metadata.contactId) {
            const channelResult = await rds.getRecordFromRDS(conDB, `SELECT ContactChannel FROM Reporting_Call_Detail WHERE ContactId = ? LIMIT 1`, [metadata.contactId]);
            channel = channelResult?.[0]?.ContactChannel ?? null;
        }

        const query = `INSERT INTO Evaluations (
            EvaluationId,
            EvaluationFormId,
            AgentId,
            ContactId,
            AutoEvaluated,
            FormTitle,
            AutomaticFail,
            EvaluationPerformedDate,
            EvaluationScore,
            PerformedBy,
            Channel,
            CreatedBy,
            EvaluationStartTime
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
            EvaluationFormId = VALUES(EvaluationFormId),
            AgentId = VALUES(AgentId),
            ContactId = VALUES(ContactId),
            AutoEvaluated = VALUES(AutoEvaluated),
            FormTitle = VALUES(FormTitle),
            AutomaticFail = VALUES(AutomaticFail),
            EvaluationPerformedDate = VALUES(EvaluationPerformedDate),
            EvaluationScore = VALUES(EvaluationScore),
            PerformedBy = VALUES(PerformedBy),
            Channel = VALUES(Channel),
            CreatedBy = VALUES(CreatedBy),
            EvaluationStartTime = VALUES(EvaluationStartTime)`;

        const params = [
            s3Data.evaluationId,
            metadata.evaluationDefinitionId,
            metadata.agentId,
            metadata.contactId,
            metadata.autoEvaluated,
            metadata.evaluationDefinitionTitle,
            metadata.score?.automaticFail ?? false,
            metadata.evaluationSubmitTimestamp,
            metadata.score?.percentage ?? null,
            metadata.evaluator,
            channel,
            metadata.creator ?? metadata.evaluator ?? null,
            metadata.evaluationStartTimestamp ?? null
        ];
        await rds.getRecordFromRDS(conDB, query, params);
    } catch (error) {
        console.error("Error while inserting evaluation data:", {
            error,
            evaluationId: s3Data?.evaluationId,
            evaluationDefinitionId: s3Data?.metadata?.evaluationDefinitionId,
            agentId: s3Data?.metadata?.agentId
        });
        throw error;
    }
};

// Returns percentage as a number if present (including 0), null for notApplicable or missing values.
const toNullableScore = (scoreObj, notApplicable = false) =>
    notApplicable ? null : (scoreObj?.percentage ?? null);

const processSectionsAndQuestionsData = async (s3Data, formData) => {
    try {
        const evaluationId = s3Data?.evaluationId;
        const evaluationFormId = s3Data?.metadata?.evaluationDefinitionId;
        const evaluationDate = s3Data?.metadata?.evaluationSubmitTimestamp;

        if (s3Data?.sections?.length) {
            const sectionQuery = `
        INSERT INTO Evaluation_Sections (
            evaluation_id,
            section_id,
            evaluation_form_id,
            title,
            avg_score,
            evaluation_date,
            ParentRefId
        ) VALUES ${s3Data.sections.map(() => "(?, ?, ?, ?, ?, ?, ?)").join(",")}
        ON DUPLICATE KEY UPDATE
            title = VALUES(title),
            avg_score = VALUES(avg_score),
            evaluation_date = VALUES(evaluation_date),
            ParentRefId = VALUES(ParentRefId)`;

            const sectionParams = s3Data.sections.flatMap(section => [
                evaluationId,
                section.sectionRefId,
                evaluationFormId,
                section.sectionTitle,
                toNullableScore(section.score, section.notApplicable),
                evaluationDate,
                section.parentSectionRefId ?? null
            ]);

            await rds.getRecordFromRDS(conDB, sectionQuery, sectionParams);
        }

        if (s3Data?.questions?.length) {
            const questionDefMap = formData ? buildFormQuestionMap(formData) : {};

            const questionQuery = `
        INSERT INTO Evaluation_Questions (
            evaluation_id,
            question_id,
            section_id,
            evaluation_form_id,
            question_text,
            answer_text,
            percentage,
            score,
            evaluation_date,
            answer_ref_ids
        ) VALUES ${s3Data.questions.map(() => "(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").join(",")}
        ON DUPLICATE KEY UPDATE
            question_text = VALUES(question_text),
            answer_text = VALUES(answer_text),
            percentage = VALUES(percentage),
            score = IF(VALUES(score) IS NULL, NULL, VALUES(score)),
            evaluation_date = VALUES(evaluation_date),
            answer_ref_ids = VALUES(answer_ref_ids)`;

            const questionParams = s3Data.questions.flatMap(q => {
                const formQuestion = questionDefMap[q.questionRefId];
                const computedScore = calculateQuestionScore(q, formQuestion);
                const answerText = extractAnswerText(q);
                const answerRefIds = extractAnswerRefIds(q);
                console.log("[populateEvaluationStats] question score:", { questionRefId: q.questionRefId, questionType: q.questionType, notApplicable: q.score?.notApplicable ?? false, percentage: q.score?.percentage ?? null, computedScore });
                return [
                    evaluationId,
                    q.questionRefId,
                    q.sectionRefId,
                    evaluationFormId,
                    q.questionText,
                    answerText,
                    toNullableScore(q.score, q.notApplicable),
                    computedScore ?? null,
                    evaluationDate,
                    answerRefIds
                ];
            });

            await rds.getRecordFromRDS(conDB, questionQuery, questionParams);
        }

    } catch (error) {
        console.error("Error while inserting/updating evaluation sections and questions data:", { error, s3Data });
        throw error;
    }
};

const establishConnectionWithRedis = async (secret) => {
    let cacheURL = JSON.parse(secret);
    cacheURL = cacheURL.cacheURL;
    if (cacheURL) {
        const client = redis.createClient({ url: "rediss://" + cacheURL });
        await client.connect();
        return client;
    }
    return false;
};

const describeEvaluationForm = async (instanceId, formId, formVersion) => {
    const command = new DescribeEvaluationFormCommand({
        InstanceId: instanceId,
        EvaluationFormId: formId,
        EvaluationFormVersion: formVersion
    });
    const response = await connectClient.send(command);
    return response.EvaluationForm;
};

const getEvaluationFormWithCache = async (instanceId, formId, formVersion, secret) => {
    const redisKey = `${formId}_EvaluationForm`;
    let redisClient = null;
    try {
        redisClient = await establishConnectionWithRedis(secret);

        if (redisClient) {
            const cached = await redisClient.get(redisKey);
            if (cached) {
                const parsed = JSON.parse(cached);
                if (parsed.version === formVersion) {
                    console.log("[populateEvaluationStats] evaluation form loaded from Redis cache:", { redisKey, version: formVersion });
                    await redisClient.quit();
                    return parsed.formData;
                }
                console.log("[populateEvaluationStats] Redis cache version mismatch — refetching form:", { redisKey, cachedVersion: parsed.version, requiredVersion: formVersion });
            } else {
                console.log("[populateEvaluationStats] Redis cache miss — fetching form from Connect API:", { redisKey });
            }
        }

        const formData = await describeEvaluationForm(instanceId, formId, formVersion);
        console.log("[populateEvaluationStats] evaluation form fetched from Connect API:", { formId, formVersion });

        if (redisClient) {
            await redisClient.set(redisKey, JSON.stringify({ version: formVersion, formData }));
            console.log("[populateEvaluationStats] evaluation form saved to Redis:", { redisKey, version: formVersion });
            await redisClient.quit();
        }

        return formData;
    } catch (error) {
        if (redisClient) {
            try { await redisClient.quit(); } catch (_) {}
        }
        console.error("Error fetching/caching evaluation form:", { error, formId });
        return null;
    }
};

const buildFormQuestionMap = (formData) => {
    const questionMap = {};
    for (const item of formData?.Items || []) {
        for (const sectionItem of item.Section?.Items || []) {
            const question = sectionItem.Question;
            if (question?.RefId) {
                questionMap[question.RefId] = question;
            }
        }
    }
    return questionMap;
};

const calculateSingleSelectScore = (s3Question, formQuestion) => {
    const selectedValue = (s3Question.answer?.values || []).find(v => v.selected === true);
    if (!selectedValue) return null;

    const options = formQuestion?.QuestionTypeProperties?.SingleSelect?.Options || [];
    const matchedOption = options.find(o => o.RefId === selectedValue.valueRefId);

    if (matchedOption?.Score == null) return null;
    return matchedOption.Score * 10;
};

const calculateNumericScore = (s3Question, formQuestion) => {
    const numericValue = parseFloat(s3Question.answer?.value);
    if (isNaN(numericValue)) return null;

    const numericOptions = formQuestion?.QuestionTypeProperties?.Numeric?.Options || [];
    const matchedOption = numericOptions.find(o => numericValue >= o.MinValue && numericValue <= o.MaxValue);

    if (matchedOption?.Score == null) return null;
    return matchedOption.Score * 10;
};

// Returns null for notApplicable questions or unsupported question types.
const calculateQuestionScore = (s3Question, formQuestion) => {
    if (s3Question.score?.notApplicable === true) return null;

    if (s3Question.questionType === 'SINGLESELECT') return calculateSingleSelectScore(s3Question, formQuestion);
    if (s3Question.questionType === 'NUMERIC') return calculateNumericScore(s3Question, formQuestion);

    return null;
};

const extractAnswerText = (question) => {
    try {
        const { questionType, answer } = question;
        if (!answer) return "";

        switch (questionType) {
            case 'SINGLESELECT':
                return answer.values?.find(v => v.selected)?.valueText || "";

            case 'MULTISELECT': {
                const selected = answer.values?.filter(v => v.selected).map(v => v.valueText) || [];
                return selected.length > 0 ? selected.join(', ') : "";
            }

            case 'TEXT':
            case 'NUMERIC':
            case 'DATETIME':
                return answer.value || "";

            default:
                return "";
        }
    } catch (error) {
        console.error("Error while extracting answer text:", { error, question });
        throw error;
    }
};

// Extracts selected answer reference IDs as a comma-separated string.
// For SINGLESELECT: returns the single selected valueRefId.
// For MULTISELECT: returns all selected valueRefIds joined by comma.
// For other types (TEXT, NUMERIC, DATETIME): returns null.
const extractAnswerRefIds = (question) => {
    try {
        const { questionType, answer } = question;
        if (!answer?.values) return null;

        switch (questionType) {
            case 'SINGLESELECT': {
                const selected = answer.values.find(v => v.selected);
                return selected?.valueRefId ?? null;
            }
            case 'MULTISELECT': {
                const selectedRefs = answer.values
                    .filter(v => v.selected)
                    .map(v => v.valueRefId);
                return selectedRefs.length > 0 ? selectedRefs.join(',') : null;
            }
            default:
                return null;
        }
    } catch (error) {
        console.error("Error while extracting answer ref ids:", { error, question });
        throw error;
    }
};

const rds = require('rds');
const Joi = require("rds/node_modules/joi");

exports.handler = async (event, context, callback) => {
    console.log("Event:", { params: event.body, headers: event.headers });
    const body = typeof event.body === "string" ? JSON.parse(event.body) : event.body;
    const schema = Joi.object().keys({
        userid: Joi.string().required(),
        queueIds: Joi.array().items(Joi.string()).required().min(1)
    }).unknown(true);
    const { error, value } = schema.validate({ ...body, ...event.headers });
    if (error) {
        return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or headers provided.", error.details);
    }
    try {
        const workflowData = await getWorkflowsData(value);
        if (!workflowData) {
            return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, 404, "No workflows found.");
        }
        return rds.apiSuccessResponse(callback, rds.apiResponseTypes.INFORMATION, rds.apiResponseCodes.OK_200, "Workflows Data fetched successfully", workflowData);
    }
    catch (error) {
        console.error("Error processing request:", error);
        return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.SERVER_ERROR_500, "Internal Server Error.");
    }
};

const getWorkflowsData = async (value) => {
    try {
        const workflowQuery = `SELECT
    wf.Id AS wfId,
    wf.Name AS wfName,
    wf.ActionEvent as wfActionEvent,
    wf.Type AS wfType,
    wc.Id as wcId,
    wc.VariableName as wcVariableName,
    wc.Operator as wcOperator,
    wc.Value as wcValue,
    act.Title AS actTitle,
    act.Id AS actId,
    act.BrowseURL as actUrl,
    act.Type AS actOperator,
    act.Channel AS actChannel,
    wq.QueueId as queueId
    FROM Workflow wf
    INNER JOIN Workflow_Queue wq ON wf.Id = wq.WorkflowId
    LEFT JOIN Workflow_Condition wc ON wc.WorkflowId = wf.Id
    INNER JOIN Action act ON act.Id IN (wf.Action1, wf.Action2, wf.Action3, wf.Action4, wf.Action5)
    WHERE wq.QueueId  IN(?)`;
        const conDB = await rds.createConnectionwithDB(value.userid, true);
        const workflowData = await rds.getRecordFromRDS(conDB, workflowQuery, [value.queueIds]);
        await rds.endConnection(conDB);
        console.log({ workflowData });
        if (!workflowData.length) {
            return null;
        }
        const response = mapWorkflowDetails(workflowData);
        console.log("Response", JSON.stringify(response));
        return response;
    } catch (error) {
        console.error("Error getting workflow data:", error);
        throw error;
    }
};

const mapWorkflowDetails = (workflowData) => {
    try {
        const workflowsMap = workflowData.reduce((map, item) => {
            const workflowId = item.wfId;
            if (!map[workflowId]) {
                map[workflowId] = {
                    workflowId: workflowId,
                    workflowName: item.wfName,
                    actionEvent: item.wfActionEvent,
                    workflowOperator: item.wfType,
                    conditions: [],
                    actions: [],
                    queues: new Set()
                };
            }
            const conditionExists = map[workflowId].conditions.some(
                (condition) => condition.id === item.wcId
            );
            if (!conditionExists) {
                map[workflowId].conditions.push({
                    id: item.wcId,
                    variableName: item.wcVariableName,
                    operator: item.wcOperator,
                    value: item.wcValue
                });
            }
            const actionExists = map[workflowId].actions.some(
                (action) => action.id === item.actId
            );
            if (!actionExists) {
                map[workflowId].actions.push({
                    id: item.actId,
                    title: item.actTitle,
                    url: item.actUrl,
                    type: item.actOperator,
                    channel: item.actChannel
                });
            }
            map[workflowId].queues.add(item.queueId);

            return map;
        }, {});

        const workflows = Object.values(workflowsMap).map((workflow) => {
            workflow.queues = Array.from(workflow.queues);
            return workflow;
        });
        return workflows;
    } catch (error) {
        console.error("Error mapping workflows details:", error);
        throw error;
    }
};
const { ConnectClient, GetMetricDataV2Command } = require("@aws-sdk/client-connect");
const { ConnectCasesClient, ListTemplatesCommand } = require("@aws-sdk/client-connectcases");
const rds = require("rds");
const moment = require('rds/node_modules/moment-timezone');
const connectClient = new ConnectClient();
const casesClient = new ConnectCasesClient();
exports.handler = async (event, context) => {
    try {
        const db_creds = await rds.getSecret(process.env.secretName);
        const conDB = await rds.createConnectionwithDB(JSON.parse(db_creds));
        const [dateTimeResult, caseParams] = await Promise.all([setCurrentDateTime(conDB), getParamsForCaseStatistics(conDB)]);
        const { EndTime, StartTime, currentDate } = dateTimeResult;
        const { templatesArn, caseDomainARN } = caseParams;
        // Define the metrics query for GetMetricDataV2
        const metricsQuery = getMetricsObject(templatesArn, caseDomainARN,StartTime, EndTime);
        // Fetch metrics using the GetMetricDataV2 API
        const command = new GetMetricDataV2Command(metricsQuery);
        const metricsData = await connectClient.send(command);
        // Process and log the metrics data (replace this with your desired logic)
        await processMetricResults(metricsData.MetricResults, conDB, currentDate);
        await rds.endConnection(conDB);
        // Return a success message
        return {
            statusCode: 200,
            body: 'Metrics fetched successfully.',
        };
    }
    catch (error) {
        // Log and return an error message
        console.error('Error:', error);
        return {
            statusCode: 500,
            body: 'Error fetching metrics.',
        };
    }
};

function getMetricsObject(templatesArn, caseDomainARN, StartTime, EndTime) {
    return {
        Metrics: [
        {
            Name: "AVG_CASE_RELATED_CONTACTS"
        },
        {
            Name: "AVG_CASE_RESOLUTION_TIME"
        },
        {
            Name: "CASES_CREATED"
        },
        {
            Name: "PERCENT_CASES_FIRST_CONTACT_RESOLVED"
        },
        {
            Name: "REOPENED_CASE_ACTIONS"
        },
        {
            Name: "RESOLVED_CASE_ACTIONS"
        }
        ],
        Filters: [{
            FilterKey: "CASE_TEMPLATE_ARN",
            FilterValues: templatesArn
        }],
        Groupings: ["CASE_TEMPLATE_ARN"],
        StartTime:new Date(StartTime),
        EndTime: new Date(EndTime),
        ResourceArn: caseDomainARN
    };
}

async function processMetricResults(metricsData, conDB, currentDate) {

    for (const metric of metricsData) {
        let stats = metric;
        let templateId = stats.Dimensions.CASE_TEMPLATE_ARN;
        const parts = templateId.split('template/');
        templateId = parts[parts.length - 1];
        let values = {};
        getCaseStats(stats, values);
        const sql = `Call UpdateCaseStats(?,?,?,?,?,?,?,?)`;
        await rds.getRecordFromRDS(conDB, sql, [templateId, values.avgCaseRelatedContact, values.avgCaseResolutionTime, values.caseCreated, values.caseResolvedFirstContact, values.reopenedCase,values.resolvedCase, currentDate]);
        console.log("Case Statistics updated!");
    }
}

function getCaseStats(stats, values) {
    const metricMapping = {
        'AVG_CASE_RELATED_CONTACTS': 'avgCaseRelatedContact',
        'AVG_CASE_RESOLUTION_TIME': 'avgCaseResolutionTime', 
        'CASES_CREATED': 'caseCreated',
        'PERCENT_CASES_FIRST_CONTACT_RESOLVED': 'caseResolvedFirstContact',
        'REOPENED_CASE_ACTIONS': 'reopenedCase',
        'RESOLVED_CASE_ACTIONS': 'resolvedCase'
    };

    stats.Collections.forEach(stat => {
        const metricName = stat.Metric.Name;
        if (metricMapping[metricName]) {
            values[metricMapping[metricName]] = stat.Value || null;
        }
    });
}
async function setCurrentDateTime(conDB) {
    const timezone = await fetchTimezone(conDB);

    const customerDatetime = moment().tz(timezone).format();
    const currentDate = customerDatetime.split('T')[0];
    const customerHours = customerDatetime.split('T')[1].split(':')[0];

    const st = moment().subtract(customerHours, 'hours').set({ minute: 0, second: 0, millisecond: 0 });
    const EndTime = moment().toISOString();
    const StartTime = moment(st).toISOString();

    return { EndTime, StartTime, currentDate};
}

async function fetchTimezone(conDB) {
    let resp = await rds.getRecordFromRDS(conDB, `SELECT * from Admin_Configurations_V2 where configName = 'Timezone'`);
    resp = resp[0].value;
    let timezone = resp.split('-')[1].trim();
    return timezone;
}

async function getParamsForCaseStatistics(conDB) {
    let templatesArn = [];
    let caseDomainARN;
    const query = `SELECT * FROM  Admin_Configurations_V2 WHERE configName = "CasesDomainARN"`;
    const result = await rds.getRecordFromRDS(conDB, query);
    if(result.length > 0 && result[0].value){
        caseDomainARN = result[0].value;
        const parts = caseDomainARN.split('domain/');
        const domainId = parts[parts.length - 1];
        const params = {
            domainId: domainId,
            maxResults: 100,
            status: [
              "Active"
            ]
        };
        const command = new ListTemplatesCommand(params);
        const templatesList = await casesClient.send(command);
        if(templatesList && templatesList.templates.length > 0){
            templatesArn = templatesList.templates.map(template => template.templateArn);
        }
    }
    return {templatesArn,caseDomainARN};
}
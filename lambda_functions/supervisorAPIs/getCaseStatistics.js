const rds = require('rds');
const Joi = require("rds/node_modules/joi");
const moment = require('rds/node_modules/moment-timezone');

exports.handler = async (event, context, callback) => {
    console.log("event", event);
    const schema = Joi.object().keys({
        statKey: Joi.string().valid('today','weekly','monthly').required()
      });
      const UserId = event.headers.userid || event.headers.Userid;
      const statKey = event.queryStringParameters.statKey;
      console.log("UserId: ", UserId, "StatKey",statKey);

      const values = schema.validate({...event.queryStringParameters});
      if (values.error) {
        return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", values.error.details);
      }
    const response = rds.response;
    try {
        const conDB = await rds.createConnectionwithDB(UserId, true);
        const {startDate, endDate} = await getDateRange(conDB,statKey);
        const sql = `SELECT * FROM CaseStats WHERE StatDate BETWEEN ? AND ?`;
        let result = await rds.getRecordFromRDS(conDB, sql, [startDate,endDate]);
        await rds.endConnection(conDB);
        console.log("Case stats:::",result);
        if(result.length > 0){
            result = getCaseAvg(result)
            response.statusCode = 200;
            response.body = JSON.stringify({result});
        }else{
            response.statusCode = 204;
            response.body = JSON.stringify({ message:"No case stats found for the selected period!"});
        }
        callback(null, response);
    }
    catch (error) {
        console.log({ error });
        response.statusCode = error.statusCode ? error.statusCode : 500;
        response.body = JSON.stringify(error);
        callback(null, response);
    }
};

async function getDateRange(conDB,statKey) {
    const timezone = await rds.getTimezone(conDB);
    const currentDate = moment().tz(timezone).format('YYYY-MM-DD');
    console.log({ currentDate });
    let startDate,endDate;
    switch (statKey) {
        case 'today':
            startDate = currentDate;
            endDate = currentDate;
            console.log("Start Date>>>>",startDate,"End Date>>>>",endDate);
            break;
        case 'weekly':
            startDate = moment(currentDate).startOf('week').format('YYYY-MM-DD');
            endDate = currentDate;
            console.log("Weekly Start Date>>>>",startDate," Weekly End Date>>>>",endDate);
            break;
        case 'monthly':
            startDate = moment(currentDate).startOf('month').format('YYYY-MM-DD');
            endDate = currentDate;
            console.log("Month Start Date>>>>",startDate,"Month End Date>>>>",endDate);
            break;
        default:
    }
    return {startDate,endDate};
}

const getCaseAvg = (stats) => {
    const avg = {
        AvgCaseResolutionTime:0
    };
    let nonNullValues = 0;
    stats.forEach(item => {
        for (let key in item) {
            if(key === "AvgCaseResolutionTime"){
                if (item[key] !== null){
                    avg.AvgCaseResolutionTime += parseFloat(item[key]);
                    nonNullValues += 1;
                }
            }else if (key !== 'TemplateId' && key !== 'StatDate') {
                const value = item[key] !== null ? parseFloat(item[key]) : 0;
                avg[key] = (avg[key] || 0) + value;
            }
        }
    });
    if(nonNullValues > 0){
        avg.AvgCaseResolutionTime = parseFloat((avg.AvgCaseResolutionTime/nonNullValues).toFixed(2));
    }
    console.log({avg});
    return avg;
}
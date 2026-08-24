const rds = require("rds");
const moment = require("rds/node_modules/moment-timezone");
const Joi = require("rds/node_modules/joi");

let dbConnection;

exports.handler = async (event, context, callback) => {
  try {
    const schema = Joi.object({
      userid: Joi.string().required(),
      agentId: Joi.string().uuid().required(),
      timezone: Joi.string().required(),
    }).unknown(true);

    const queryParameters = event.queryStringParameters || {};
    const { error, value } = schema.validate({ ...event.headers, ...queryParameters });

    if (error) {
      console.error("Validation Error:", {
        error: error.details,
        queryParams: event.queryStringParameters
      });
      return rds.apiErrorResponse(
        callback,
        rds.apiResponseTypes.ERRORS,
        rds.apiResponseCodes.UNPROCESSABLE_422,
        "Invalid input data.",
        error.details
      );
    }
    const currentDate = moment().tz(value.timezone); // Get the current date in the specified timezone
    const startOfDay = currentDate.clone().startOf('day').format("YYYY-MM-DD HH:mm:ss");
    const endOfDay = currentDate.clone().endOf('day').format("YYYY-MM-DD HH:mm:ss");

    const sql = `WITH raw_data AS (
        SELECT
            EventTimeStamp AS StartTime,
            COALESCE(
              CASE
                WHEN CurrentContactState IS NULL THEN
                  CASE
                    WHEN CurrentState = 'Available' THEN 'Ready'
                    ELSE CurrentState
                  END
                ELSE CurrentContactState
              END,
              'N/A'
            ) AS AgentContactState,
            CASE
              WHEN CurrentState = 'Available' THEN 'Ready'
              ELSE CurrentState
            END AS Reason,
            UserId
        FROM User_Event_Detail
        WHERE UserId = ?
    ),
    calc AS (
        SELECT
            StartTime,
            AgentContactState,
            Reason,
            ABS(
              TIMESTAMPDIFF(
                SECOND,
                LAG(StartTime) OVER (PARTITION BY UserId ORDER BY StartTime DESC),
                StartTime
              )
            ) AS TimeInState,
            UserId
        FROM raw_data
        ORDER BY StartTime DESC
    ),
    marked AS (
        SELECT
            *,
            CASE
                WHEN LAG(AgentContactState) OVER (
                        PARTITION BY UserId
                        ORDER BY StartTime DESC
                    ) = AgentContactState
                AND LAG(Reason) OVER (
                        PARTITION BY UserId
                        ORDER BY StartTime DESC
                    ) = Reason
                THEN 0
                ELSE 1
            END AS is_new_group
        FROM calc
    ),
    grouped AS (
        SELECT
            *,
            SUM(is_new_group) OVER (
              PARTITION BY UserId
              ORDER BY StartTime DESC
              ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
            ) AS group_id
        FROM marked
    ),
    StateHistory AS (
        SELECT
        MIN(StartTime) AS StartTime,
        AgentContactState,
        Reason,
        SUM(TimeInState) AS TimeInState
    FROM grouped
    GROUP BY
        UserId,
        group_id,
        AgentContactState,
        Reason
    ORDER BY
        StartTime DESC,group_id  asc
    LIMIT 18446744073709551615 OFFSET 1
    )
    SELECT * FROM StateHistory WHERE TimeInState > 0;`;

    const fields = [value.agentId, startOfDay, endOfDay];
    dbConnection = await rds.createConnectionwithDB(value.userid, true);
    const result = await rds.getRecordFromRDS(dbConnection, sql, fields);
    await rds.endConnection(dbConnection);

    if (result?.length) {
      const agentStateHistory = result.map(item => ({
        StartTime: item.StartTime,
        State: item.AgentContactState,
        Reason: item.Reason,
        TimeInState: item.TimeInState,
      }));

      return rds.apiSuccessResponse(
        callback,
        rds.apiResponseTypes.INFORMATION,
        rds.apiResponseCodes.OK_200,
        "Agent state history fetched successfully.",
        agentStateHistory
      );
    } else {
      console.log('State history not found in DB');
      return rds.apiSuccessResponse(
        callback,
        rds.apiResponseTypes.INFORMATION,
        rds.apiResponseCodes.OK_200,
        "No state history found for the provided user.",
        []
      );
    }

  } catch (err) {
    console.error("Error while fetching agent state history details:", { err, event });
    return rds.apiErrorResponse(
      callback,
      rds.apiResponseTypes.ERRORS,
      rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500,
      "Internal server error."
    );
  }
};
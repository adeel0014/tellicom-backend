const rds = require("rds");
const moment = require("rds/node_modules/moment");


exports.handler = async (event, context, callback) => {
  console.log('Event ', JSON.stringify(event));
  for (const record of event.Records) {
    const parsedRecord = JSON.parse(record.body);
    await processHoursOfOpeartion(parsedRecord);
  }
};

async function processHoursOfOpeartion(record) {
  let hoursOfOperationId = record?.data.HoursOfOperationId;
  console.log({ hoursOfOperationId });
  let dbConnection = null;
  if (hoursOfOperationId) {
    try {

      let hoursConfig = record.data.Config;
      console.log({ hoursConfig });
      const Description = record.data.Description;
      const Name = record.data.Name;
      const TimeZone = record.data.TimeZone;

      let sql = `Delete FROM Hours_Of_Operation where Id=?`;

      let insert = `INSERT INTO Hours_Of_Operation (Id, Name, TimeZone, Description, Day, StartTime, EndTime, UTCStartTime, UTCEndTime)
              VALUES (?, ?, ?,?, ?, ?,?, ?, ?)`;

      const db_creds = await rds.getSecret(process.env.secretName);
      console.log({db_creds});
      dbConnection = await rds.createConnectionwithDB(JSON.parse(db_creds));
      await dbConnection.promise().beginTransaction();


      await rds.getRecordFromRDS(dbConnection, sql, [hoursOfOperationId]);
      if (record?.action != 'DeleteHoursOfOperation') {
        for (const config of hoursConfig) {

          let startTime = config.StartTime.Hours + ":" + config.StartTime.Minutes;
          let endTime = config.EndTime.Hours + ":" + config.EndTime.Minutes;

          const combinedDatetimeInInputTimezone = moment.tz(`${moment().format('YYYY-MM-DD')} ${startTime}`, 'YYYY-MM-DD HH:mm', TimeZone);
          const datetimeInUTC = moment.utc(combinedDatetimeInInputTimezone);
          const startUtcTime = datetimeInUTC.format('HH:mm');
          console.log('UTC Time:', startUtcTime);

          const endcombinedDatetimeInInputTimezone = moment.tz(`${moment().format('YYYY-MM-DD')} ${endTime}`, 'YYYY-MM-DD HH:mm', TimeZone);
          const enddatetimeInUTC = moment.utc(endcombinedDatetimeInInputTimezone);
          const endtUtcTime = enddatetimeInUTC.format('HH:mm');
          console.log('UTC Time:', endtUtcTime);


          const fields = [hoursOfOperationId, Name, TimeZone, Description, config.Day, startTime, endTime, startUtcTime, endtUtcTime];
          await rds.getRecordFromRDS(dbConnection, insert, fields);
        }
      }

      console.log('Commit transaction');
      await dbConnection.promise().commit();
      await rds.endConnection(dbConnection);

    } catch (error) {
      console.log({ error });
      if (dbConnection)
        await dbConnection.promise().rollback();

      throw error;
    }
  }
}
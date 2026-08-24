const { SQSClient, SendMessageBatchCommand } = require("@aws-sdk/client-sqs");
const sqs = new SQSClient();
const rds = require('rds');
const moment = require('rds/node_modules/moment-timezone');

exports.handler = async (event) => {
  try {
    const customers = await getCustomerIds();
    if (customers.length) {
      await fetchAndProcessAnnouncements(customers);
      console.log("Announcements fetched and processed to all customers!");
    } else {
      console.log("No customers found!");
    }
  } catch (error) {
    console.error('Error fetching announcement:', error);
    throw error;
  }
};

const fetchAndProcessAnnouncements = async (customers) => {
  for (const customer of customers) {
    let conDB;
    try {
      conDB = await rds.createConnectionwithDB(customer, true);
      const timezone = await rds.getTimezone(conDB);
      const timeNow = await rds.formatTimezone(timezone, new Date());
      const futureTime = await rds.formatTimezone(
        timezone,
        new Date(Date.now() + 15 * 60 * 1000)
      );
      const query = `SELECT Id, StartDateTime FROM Announcements WHERE StartDateTime BETWEEN ? AND ? AND IsDeleted = 0;`;
      const announcements = await rds.getRecordFromRDS(conDB, query, [timeNow, futureTime]);
      if (announcements.length) {
        await sendAnnouncementsToSQS(announcements, customer, timezone);
      }
      await rds.endConnection(conDB);
    } catch (error) {
      console.error(`Error processing announcements for customer ${customer}:`, error);
      if (conDB) {
        await rds.endConnection(conDB);
      }
    }
  }
};

const sendAnnouncementsToSQS = async (announcementsData, customer, timezone) => {
  try {
    const messages = announcementsData.map((data) => {
      data.UserId = customer;
      data.Action = "newNotification";
      const publishTime = moment.utc(data.StartDateTime).format('YYYY-MM-DD HH:mm:ss');
      const announcementTime = moment.tz(publishTime, timezone).utc().toISOString();
      const timeDifferenceInSeconds = Math.max(0, Math.floor((new Date(announcementTime) - new Date()) / 1000));

      return {
        Id: data.Id.toString(),
        MessageBody: JSON.stringify(data),
        DelaySeconds: timeDifferenceInSeconds
      };
    });

    const batchSize = 10;
    for (let i = 0; i < messages.length; i += batchSize) {
      const batch = messages.slice(i, i + batchSize);
      const SQSparams = {
        QueueUrl: process.env.queueUrl,
        Entries: batch
      };
      const command = new SendMessageBatchCommand(SQSparams);
      await sqs.send(command);
    }
  } catch (error) {
    console.error('Error sending announcements to SQS:', error);
    throw error;
  }
};

const getCustomerIds = async () => {
  let client;
  try {
    client = await rds.getCacheConnection(process.env.cacheURL);
    let customerIds = await client.get('customers');
    await client.quit();
    if (customerIds) {
      return JSON.parse(customerIds);
    }
  } catch (error) {
    console.error('Error fetching customerIds:', error);
    if (client) {
      await client.quit();
    }
    throw error;
  }
};
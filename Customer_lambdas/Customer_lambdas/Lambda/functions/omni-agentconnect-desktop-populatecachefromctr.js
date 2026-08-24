const rds = require('rds');

exports.handler = async function(event, context) {
  console.log("Event Record", event.Records.length);

  try {
    let records = event.Records;
    for (const record of records) {
      const payload = Buffer.from(record.kinesis.data, "base64").toString();
      let parsedData = JSON.parse(payload);
      if (parsedData.Agent) {
        await processStreamData(parsedData);
      }
    }
  }
  catch (err) {
    console.error('Error in populate cache from ctr:', {error: err, eventRecord: event.Records});
    throw err;
  }

};

function getAgentId(record) {
  return record?.Agent?.ARN?.substring(record.Agent.ARN.lastIndexOf("/") + 1) ?? record?.Agent?.ARN ?? null;
}

async function processStreamData(data) {
  const client = await  rds.createRedisConnection(process.env.cacheURL, process.env.secretName);
  if (client) {
    const agentId = await getAgentId(data);
    client.del(`${agentId}_NPS`);
    client.del(`${agentId}_AHT`);
    client.del(`${agentId}_ContactStatsWidget`);
    await client.quit();
  }
}

const rds = require("rds");
const moment = require("rds/node_modules/moment");

function parseRequestParams(event) {
  const UserId = event.headers.userid || event.headers.Userid;
  const source = event.headers.source;
  const startDate = event["startDate"];
  const endDate = event["endDate"];

  console.log("startDate: ", startDate);
  console.log("endDate: ", endDate);

  const startD = new Date(startDate).setHours(0, 0, 0);
  const endD = new Date(endDate).setHours(23, 59, 59);
  const sDate = moment(startD).format('YYYY-MM-DD HH:mm:ss');
  const eDate = moment(endD).format('YYYY-MM-DD HH:mm:ss');

  const queueIds = event['queueId'].split(',');
  console.log({ queueIds });
  const queueId = queueIds[0];
  console.log({ queueId });

  return {
    UserId,
    source,
    sDate,
    eDate,
    queueId,
    queueGrace: event['queueGrace'],
    slaThreshold: event['sla']
  };
}

function buildQuery(sDate, eDate, queueId) {
  return `SELECT ContactId, ConnectedToAgentTimestamp, InitiationTimestamp, InitiationMethod, QueueDuration, DisconnectReason, QueueName
    FROM Reporting_Call_Detail
    WHERE ((InitiationTimestamp between "${sDate}" AND "${eDate}")
    AND QueueId = '${queueId}'
    AND QueueDuration is not NULL
    );`;
}

function groupByDate(result) {
  const groups = result.reduce((groups, item) => {
    const date = item.InitiationTimestamp.toLocaleDateString();
    if (!groups[date]) {
      groups[date] = [];
    }
    groups[date].push(item);
    return groups;
  }, {});

  return Object.keys(groups).map((date) => ({
    date,
    dateViseData: groups[date]
  }));
}

function isOutbound(item) {
  return item.InitiationMethod === 'OUTBOUND';
}

function isInboundType(item) {
  return item.InitiationMethod == 'INBOUND' ||
    item.InitiationMethod == 'TRANSFER' ||
    item.InitiationMethod == 'QUEUE_TRANSFER' ||
    item.InitiationMethod == 'WEBRTC_API';
}

function isAbandonedWithinGrace(item, queueGrace) {
  return item.ConnectedToAgentTimestamp == null &&
    isInboundType(item) &&
    item.DisconnectReason == 'CUSTOMER_DISCONNECT' &&
    item.QueueDuration <= queueGrace;
}

function isAbandoned(item) {
  return item.ConnectedToAgentTimestamp == null &&
    isInboundType(item) &&
    item.DisconnectReason == 'CUSTOMER_DISCONNECT';
}

function isNotHandledNotAbandoned(item) {
  return item.ConnectedToAgentTimestamp == null &&
    isInboundType(item) &&
    item.DisconnectReason != 'CUSTOMER_DISCONNECT';
}

function processItem(item, slaThreshold, queueGrace, metrics) {
  if (isOutbound(item)) {
    metrics.outbound++;
    return;
  }

  if (item.QueueDuration <= slaThreshold && item.QueueDuration != null) {
    metrics.count++;
  }

  metrics.queueMax = metrics.queueMax < item.QueueDuration ? item.QueueDuration : metrics.queueMax;

  if (isAbandonedWithinGrace(item, queueGrace)) {
    metrics.abandonedWitinQueueGrace++;
  } else if (isAbandoned(item)) {
    metrics.contactAbandoned++;
  } else if (isNotHandledNotAbandoned(item)) {
    metrics.notHandledNotAbandoned++;
  }
}

function calculateMetrics(dateViseData, slaThreshold, queueGrace) {
  const metrics = {
    count: 0,
    queueMax: 0,
    contactAbandoned: 0,
    abandonedWitinQueueGrace: 0,
    notHandledNotAbandoned: 0,
    outbound: 0,
    queueName: ''
  };

  for (let item of dateViseData) {
    metrics.queueName = item.QueueName;
    processItem(item, slaThreshold, queueGrace, metrics);
  }

  return metrics;
}

function buildDailyData(date, metrics, size) {
  const slaValue = Number((((metrics.count - metrics.abandonedWitinQueueGrace) / size) * 100).toFixed());
  console.log({ slaValue });

  return {
    "date": new Date(date).toISOString(),
    "QueueName": metrics.queueName,
    "Offered": size,
    'MaxQueueTime': metrics.queueMax,
    "ContactsHandled": size - metrics.contactAbandoned - metrics.notHandledNotAbandoned,
    "ContactsAbandoned": metrics.contactAbandoned,
    "SLA(ServiceLevel%)": slaValue === 0 ? '--' : slaValue
  };
}

function processGroup(group, slaThreshold, queueGrace) {
  console.log("Item: ", group);

  const metrics = calculateMetrics(group.dateViseData, slaThreshold, queueGrace);
  const size = (Object.keys(group.dateViseData).length) - metrics.abandonedWitinQueueGrace - metrics.outbound;

  if (size <= 0) return null;

  const dailyData = buildDailyData(group.date, metrics, size);
  console.log({ dailyData });

  return dailyData;
}

function transformResults(groupArrays, slaThreshold, queueGrace) {
  const res = [];

  for (let group of groupArrays) {
    const dailyData = processGroup(group, slaThreshold, queueGrace);
    if (dailyData) {
      res.push(dailyData);
    }
  }

  return res;
}

async function fetchAndProcessData(UserId, source, params) {
  let conDB;
  try {
    conDB = await rds.createConnectionwithDB(UserId, true, source);
    const query = buildQuery(params.sDate, params.eDate, params.queueId);
    const result = await rds.getRecordFromRDS(conDB, query);
    console.log("result", result);
    await rds.endConnection(conDB);
    console.log("Connection Ended Successfully");

    if (result.length === 0) return null;

    const groupArrays = groupByDate(result);
    const contacts = transformResults(groupArrays, params.slaThreshold, params.queueGrace);

    return {
      status: "200",
      Contacts: contacts
    };
  } catch (error) {
    console.error("Error: ", error);
    if (conDB) {
      await rds.endConnection(conDB);
    }
    throw error;
  }
}

exports.handler = async (event, context, callback) => {
  console.log("Events:", event);

  const params = parseRequestParams(event);
  let obj;

  try {
    obj = await fetchAndProcessData(params.UserId, params.source, params);
    callback(null, obj);
  } catch (err) {
    console.log("err ", err);
    obj = {
      status: err.statusCode || 501,
      body: err
    };
    callback(null, obj);
  }
};
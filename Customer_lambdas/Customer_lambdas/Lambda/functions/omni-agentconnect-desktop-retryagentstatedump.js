const { SQSClient, ReceiveMessageCommand, GetQueueAttributesCommand, DeleteMessageCommand } = require("@aws-sdk/client-sqs");
const mysql = require('rds/node_modules/mysql2');
const momentTimezone = require('rds/node_modules/moment-timezone');
const rds = require('rds');
const sqsClient = new SQSClient();
exports.handler = async function (event, context, callback) {
    try {
        const params = getParams();
        const command = new GetQueueAttributesCommand(params);
        const sqsData = await sqsClient.send(command);
        const { ApproximateNumberOfMessages, ApproximateNumberOfMessagesNotVisible, ApproximateNumberOfMessagesDelayed } = sqsData.Attributes;
        const totalCount = parseInt(ApproximateNumberOfMessages) + parseInt(ApproximateNumberOfMessagesNotVisible) + parseInt(ApproximateNumberOfMessagesDelayed);

        console.log("Total Messages in SQS: " + totalCount);

        // If fetchMsg relies on the loop index, keep the for loop
        for (let i = 0; i < totalCount; i++) {
            await fetchMsg();
        }

        const response = {
            statusCode: 200,
            headers: {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': '*'
            },
            body: JSON.stringify({ message: "Data has been updated successfully" }),
            isBase64Encoded: false
        };
        callback(null, response);
    }
    catch (error) {
        const response = {
            statusCode: 500,
            headers: {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': '*'
            },
            body: JSON.stringify(error),
            isBase64Encoded: false
        };
        console.log("Error while processing:", error);
        callback(null, response);
    }

};

function getParams() {
    return {
        QueueUrl: process.env.sqsURL,
        AttributeNames: [
            "ApproximateNumberOfMessages",
            "ApproximateNumberOfMessagesNotVisible",
            "ApproximateNumberOfMessagesDelayed"
        ]
    };


}

async function fetchMsg() {
    const sqsParams = {
        QueueUrl: process.env.sqsURL,
        MaxNumberOfMessages: 1
    };
    const command = new ReceiveMessageCommand(sqsParams);
    const sqsMessage = await sqsClient.send(command);

    if (sqsMessage.Messages) {
        const receipt = sqsMessage.Messages[0].ReceiptHandle;
        let event = JSON.parse(sqsMessage.Messages[0].Body);
        const RecordsLength = event?.Records?.length;
        const db_credentials = await rds.getSecret(process.env.secretName);
        const conDB = await rds.createConnectionwithDB(JSON.parse(db_credentials));

        try {
            const tasks = [];
            for (let i = 0; i < RecordsLength; i++) {
                const record = event.Records[i];
                let payload = Buffer.from(record.kinesis.data, "base64").toString("utf-8");
                console.log("Decoded payload:", payload);
                payload = JSON.parse(payload);
                if (payload.EventType !== 'HEART_BEAT')
                    tasks.push(CheckIfUserExists(conDB, payload, i, event.Records.length - 1));
            }

            await Promise.all(tasks);
            await deleteMessageFromSQS(receipt);
        }
        catch (error) {
            console.log("Error while inserting data:", { error, payload });
            if (error.code === 'ER_DUP_ENTRY')
                await deleteMessageFromSQS(receipt);
        }
        finally {
            console.log(`ending DB connection!`);
            await endConnection(conDB);
        }
    }
}


async function deleteMessageFromSQS(receipt) {
    const deleteSqsParams = {
        QueueUrl: process.env.sqsURL,
        ReceiptHandle: receipt
    };
    const command = new DeleteMessageCommand(deleteSqsParams);
    await sqsClient.send(command);
}

function getAwsConnectNo(RecordsLength, event) {
    let AWSConnectNo;
    for (let i = 0; i < RecordsLength; i++) {
        let record = event.Records[i];
        let payload = Buffer.from(JSON.stringify(record.kinesis.data), "base64").toString("ascii");
        const payload1 = JSON.parse(payload);
        AWSConnectNo = payload1["InstanceARN"].substring(payload1["InstanceARN"].indexOf("/") + 1);
    }
    return AWSConnectNo;
}

async function CheckIfUserExists(conDB, record, index, length) {
    const id = record.AgentARN.substring(record.AgentARN.lastIndexOf("/") + 1);
    const searchSQL = `(SELECT COUNT(*) AS count FROM Users WHERE UserID=?)`;
    const result = await getRecordFromRDS(conDB, searchSQL, [id]);
    const count = result[0]?.count || 0;
    if (count) {
        await insertRecordInRDS(conDB, record);
    }
}

async function endConnection(conDB) {
    return new Promise((resolve, reject) => {
        conDB.end((error) => (error ? reject(error) : resolve("ConnectionEnded")));
    });
}
async function insertRecordInRDS(conDB, record) {
    try {
        const getZone = await getTimezone(conDB);
        const { id, max, agentState, agentStateStartTime, previousState, PreviousStateStartTime, username } = extractValues(record, getZone);
        const promises = [];

        for (let i = 0; i < max; i++) {
            const promise = async () => {
                let PreviousContactState = null;
                let PreviousContactStartTime = null;
                let PreviousContactStateChannel = null;
                let CurrentContactState = null;
                let CurrentContactStartTime = null;
                let CurrentContactStateChannel = null;

                if (record.PreviousAgentSnapshot !== null) {
                    const previousContact = record.PreviousAgentSnapshot?.Contacts[i] || {};
                    PreviousContactState = previousContact.State || null;
                    PreviousContactStartTime = formatTimezone(getZone, previousContact.StateStartTimestamp);
                    PreviousContactStateChannel = previousContact.Channel || null;
                }

                if (record.CurrentAgentSnapshot !== null) {
                    const currentContact = record.CurrentAgentSnapshot?.Contacts[i] || {};
                    CurrentContactState = currentContact.State || null;
                    CurrentContactStartTime = formatTimezone(getZone, currentContact.StateStartTimestamp);
                    CurrentContactStateChannel = currentContact.Channel || null;
                }
                const EventTimestamp = formatTimezone(getZone, record.EventTimestamp);
                let conDetailString;
                let conDetail = [];
                let contactDetail = record.CurrentAgentSnapshot?.Contacts || [];

                if (contactDetail.length > 0) {
                    conDetail = contactDetail.map(contact => contact.ContactId);
                }

                conDetailString = conDetail.length > 0 ? conDetail.toString() : null;
                const userEventPayload = {
                    record, 
                    id, 
                    conDetailString, 
                    agentState, 
                    agentStateStartTime, 
                    CurrentContactState, 
                    CurrentContactStartTime, 
                    EventTimestamp, 
                    previousState, 
                    PreviousStateStartTime, 
                    PreviousContactState, 
                    PreviousContactStartTime, 
                    PreviousContactStateChannel, 
                    CurrentContactStateChannel, 
                    username
                };
                await saveUserEvent(conDB, userEventPayload);
            };

            promises.push(promise());
        }

        if (max === 0) {
            const promise = async () => {
                const CurrentContact = record.CurrentAgentSnapshot?.Contacts[0] || {};
                const PreviousContact = record.PreviousAgentSnapshot?.Contacts[0] || {};

                const CurrentContactState = CurrentContact.State || null;
                const CurrentContactStartTime = formatTimezone(getZone, CurrentContact.StateStartTimestamp);
                const CurrentContactStateChannel = CurrentContact.Channel || null;

                const PreviousContactState = record.PreviousAgentSnapshot ? PreviousContact.State || null : null;
                const PreviousContactStartTime = formatTimezone(getZone, PreviousContact.StateStartTimestamp);
                const PreviousContactStateChannel = record.PreviousAgentSnapshot ? PreviousContact.Channel || null : null;

                const EventTimeStamp = formatTimezone(getZone, record.EventTimeStamp);

                let conDetailString;
                let conDetail = [];
                let contactDetail = record.CurrentAgentSnapshot?.Contacts || [];

                if (contactDetail.length > 0) {
                    conDetail = contactDetail.map(contact => contact.ContactId);
                }

                conDetailString = conDetail.length > 0 ? conDetail.toString() : null;
                const userEventPayload2 = {
                    record, 
                    id, 
                    conDetailString, 
                    agentState, 
                    agentStateStartTime, 
                    CurrentContactState, 
                    CurrentContactStartTime, 
                    EventTimeStamp, 
                    previousState, 
                    PreviousStateStartTime, 
                    PreviousContactState, 
                    PreviousContactStartTime, 
                    PreviousContactStateChannel, 
                    CurrentContactStateChannel, 
                    username
                };
                await saveUserEvent2(conDB, userEventPayload2);
            };

            promises.push(promise());
        }

        await Promise.all(promises);
    } catch (error) {
        console.log("Error while inserting data:", { error, record });
    }
}



function extractValues(record, timezone) {
    const id = record.AgentARN.substring(record.AgentARN.lastIndexOf("/") + 1);

    const agentStatus = record.CurrentAgentSnapshot.AgentStatus;
    const agentState = agentStatus.Type === 'ROUTABLE' ? 'Available' : agentStatus.Name;
    const agentStateStartTime = formatTimezone(timezone, agentStatus.StartTimestamp);

    const previousAgentStatus = record.PreviousAgentSnapshot?.AgentStatus;
    const previousState = previousAgentStatus?.Type === 'ROUTABLE' ? 'Available' : previousAgentStatus?.Name;
    const PreviousStateStartTime = formatTimezone(timezone, previousAgentStatus?.StartTimestamp || null);

    const prevLength = record.PreviousAgentSnapshot?.Contacts?.length || 0;
    const currLength = record.CurrentAgentSnapshot?.Contacts?.length || 0;
    const max = Math.max(currLength, prevLength);

    const username = record.CurrentAgentSnapshot.Configuration?.Username || null;

    return { id, max, agentState, agentStateStartTime, previousState, PreviousStateStartTime, username };
}


async function InsertIntoRDS(con, sql, fields) {
    let promise = new Promise((resolve, reject) => {
        con.query(sql, fields, function (err, result) {
            if (err) {
                reject(err);
            }
            resolve(result);
        });
    });
    let result = await promise;
    return result;
}



async function getRecordFromRDS(con, query, queryFields) {
    const sql = query;
    console.log(queryFields);
    return new Promise((resolve, reject) => {
        con.query(sql, queryFields, function (err, result, fields) {
            if (err) {
                console.log("Query failed", err);

                reject(err);
            }
            else {
                resolve(result);
            }
        });
    });
}




async function getTimezone(conDB) {
    try {
        const sql = `SELECT * from Admin_Configurations_V2 where configName = 'Timezone'`;
        let timezoneStr = await getRecordFromRDS(conDB, sql, []);
        timezoneStr = timezoneStr[0]?.value;
        if (timezoneStr) {
            let timezone = timezoneStr.split('-')[1].trim();
            console.log("TimeZone:", timezone);
            return timezone;
        }
        return null;

    }
    catch (err) {
        console.log("Error while getting Timezone:", err);
        return null;
    }
}

function formatTimezone(timezone, datetime) {
    try {
        if (datetime === null || datetime === 'null') {
            return null;
        }
        datetime = momentTimezone(datetime).tz(timezone).format();
        let date = datetime.split('T')[0];
        let time = datetime.split('T')[1];
        if (time.includes('+'))
            time = time.split('+')[0];
        else {
            time = time.split('-')[0];
        }
        time = time.replace('Z', '');
        datetime = date + ' ' + time;
        return datetime;
    }
    catch (error) {
        console.log("Error while formating the timezone", { error, timezone, datetime });
        return null;
    }
}

async function saveUserEvent(conDB, userEventPayload) {
    const {
        record, 
        id, 
        conDetailString, 
        agentState, 
        agentStateStartTime, 
        CurrentContactState, 
        CurrentContactStartTime, 
        EventTimestamp, 
        previousState, 
        PreviousStateStartTime, 
        PreviousContactState, 
        PreviousContactStartTime, 
        PreviousContactStateChannel, 
        CurrentContactStateChannel, 
        username
    } = userEventPayload;

    try {
        const currentStateType = record.CurrentAgentSnapshot.AgentStatus.Type;
        const previousStateType = record.PreviousAgentSnapshot.AgentStatus.Type;

        const sql = `INSERT INTO User_Event_Detail(EventId, AWSAccountId, UserId, ContactId, CurrentState, CurrentStateTime, CurrentContactState, CurrentContactStartTime, EventTimeStamp, EventType, PreviousState, PreviousStateTime, PreviousContactState, CurrentStateType, PreviousStateType, PreviousContactStartTime, PreviousContactChannel, CurrentContactChannel, Username)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

        const parameters = [
            record.EventId,
            record.AWSAccountId,
            id,
            conDetailString,
            agentState,
            agentStateStartTime,
            CurrentContactState,
            CurrentContactStartTime,
            EventTimestamp,
            record.EventType,
            previousState,
            PreviousStateStartTime,
            PreviousContactState,
            currentStateType,
            previousStateType,
            PreviousContactStartTime,
            PreviousContactStateChannel,
            CurrentContactStateChannel,
            username
        ];
        await InsertIntoRDS(conDB, sql, parameters);
    }
    catch (error) {
        console.log("Error while inserting data:", { error, record });
        throw error;
    }
}



async function saveUserEvent2(conDB, userEventPayload2) {
    const {
        record, 
        id, 
        conDetailString, 
        agentState, 
        agentStateStartTime, 
        CurrentContactState, 
        CurrentContactStartTime, 
        EventTimeStamp, 
        previousState, 
        PreviousStateStartTime, 
        PreviousContactState, 
        PreviousContactStartTime, 
        PreviousContactStateChannel, 
        CurrentContactStateChannel, 
        username
    } = userEventPayload2;
    const currentStateType = record.CurrentAgentSnapshot.AgentStatus.Type;
    const previousStateType = record.PreviousAgentSnapshot.AgentStatus.Type;

    const sql = `INSERT IGNORE INTO User_Event_Detail(EventId, AWSAccountId, UserId, ContactId, CurrentState, CurrentStateTime, CurrentContactState, CurrentContactStartTime, EventTimeStamp, EventType, PreviousState, PreviousStateTime, PreviousContactState, PreviousContactStartTime, PreviousContactChannel, CurrentContactChannel, Username, CurrentStateType, PreviousStateType)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

    const parameters = [
        record.EventId,
        record.AWSAccountId,
        id,
        conDetailString,
        agentState,
        agentStateStartTime,
        CurrentContactState,
        CurrentContactStartTime,
        EventTimeStamp,
        record.EventType,
        previousState,
        PreviousStateStartTime,
        PreviousContactState,
        PreviousContactStartTime,
        PreviousContactStateChannel,
        CurrentContactStateChannel,
        username,
        currentStateType,
        previousStateType
    ];

    await InsertIntoRDS(conDB, sql, parameters);
}
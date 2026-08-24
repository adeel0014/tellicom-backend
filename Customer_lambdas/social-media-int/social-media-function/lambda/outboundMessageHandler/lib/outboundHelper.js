const { DynamoDBClient } = require("@aws-sdk/client-dynamodb");
const { DynamoDBDocumentClient, GetCommand, DeleteCommand, UpdateCommand } = require("@aws-sdk/lib-dynamodb");
const baseClient  = new DynamoDBClient();
const ddb = DynamoDBDocumentClient.from(baseClient);
const PARTICIPANT_LEFT_CONTENT_TYPE =
  'application/vnd.amazonaws.connect.event.participant.left';
const { CONTACT_TABLE } = process.env;


const lookupContactId = async (contactId) => {
  const params = {
    TableName: CONTACT_TABLE,
    Key: {
      contactId,
    },
  };

  console.log('Contact Id Lookup Request', params);

  const command = new GetCommand(params);
  const result = await ddb.send(command);
  console.log('Contact Id Lookup Result', result);


  if (result.Item === undefined || result.Item === null) {
    console.log(`No Contact Match Found for ${contactId}`);
    return null;
  }

  return result.Item.contactId !== undefined ? result.Item : null;
};

const deleteRecord = async (contactId) => {
  const params = {
    TableName: CONTACT_TABLE,
    Key: {
      contactId,
    },
  };
  console.log('Contact Id Delete Request', params);
  const command = new DeleteCommand(params);
  const result = await ddb.send(command);
  console.log('Contact Id Delete Result', result);

};

async function saveMessageId(messageId, contactId) {
  const params = {
      TableName: process.env.CONTACT_TABLE,
      Key: {
          contactId: contactId,
      },
      UpdateExpression: 'set messageId = :value1',
      ExpressionAttributeValues: {
          ':value1': messageId
      },
      ReturnValues: 'UPDATED_NEW'
  };
  console.log("PARAMS", params);
  const command = new UpdateCommand(params);
  const result = await ddb.send(command);
  console.log("Put succeeded.", result);
}

module.exports = {
  lookupContactId,
  deleteRecord,
  saveMessageId
};

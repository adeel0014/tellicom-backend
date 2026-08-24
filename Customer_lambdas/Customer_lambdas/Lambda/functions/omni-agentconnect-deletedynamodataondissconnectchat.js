const AWS = require('socialmedia/node_modules/aws-sdk');
const dynamoDB = new AWS.DynamoDB.DocumentClient();
exports.handler = async (event) => {
    if (event.detail.eventType == 'DISCONNECTED' && !event.detail.agentInfo && !event.detail.queueInfo) {
    const contactId = event?.detail?.contactId;
    const findParams = {
        TableName: process.env.facebookWebhook,
        FilterExpression: 'contactId = :contactId',
        ExpressionAttributeValues: { ':contactId': contactId }
    };
    try {
        const data = await dynamoDB.scan(findParams).promise();
        // Check if item is found
        if (!data.Items.length) {
            console.log('no record exists in the dynamo-db against contact id');
            return false;
        }
        const deleteParams = {
            TableName: process.env.facebookWebhook,
            Key: {
                "SenderID": data.Items[0].SenderID 
            }
        };
        await dynamoDB.delete(deleteParams).promise();
        console.log('Delete successful');
        return { statusCode: 200, body: 'Delete successful' };
    } catch (error) {
        console.error('Error deleting item:', error);
        throw error;
    }
 }
};
const { SQSClient, SendMessageCommand } = require("@aws-sdk/client-sqs");
const sqsClient = new SQSClient();

let populateQueueStatsURL = process.env.populateQueueStatsURL;
let realTimequeueURL = process.env.realTimeQueueURL;


exports.handler = async (event) => {

    await sendDataToQueues();

}

async function sendDataToQueues() {
    let i = 5;
    for (let delay = i; delay <= 120; delay += i) {

        const params1 = {
            DelaySeconds: delay,
            MessageBody: JSON.stringify({
                DelaySeconds: delay
            }),
            QueueUrl: populateQueueStatsURL
        }

        console.log("PARAMS: ", params1);
        const command1 = new SendMessageCommand(params1);
        const data1 = await sqsClient.send(command1);
        console.log("DATA1: ", data1);

        const params2 = {
            DelaySeconds: delay,
            MessageBody: JSON.stringify({
                DelaySeconds: delay
            }),
            QueueUrl: realTimequeueURL
        }

        console.log("PARAMS REAL TIME: ", params2);
        const command2 = new SendMessageCommand(params2);
        const data2 = await sqsClient.send(command2);
        console.log("DATA2: ", data2);
    }

}
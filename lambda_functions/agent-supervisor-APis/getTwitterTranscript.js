const { ConnectClient, DescribeContactCommand, GetContactAttributesCommand } = require("@aws-sdk/client-connect");
const CryptoJS = require("rds/node_modules/crypto-js");
const rds = require("rds");

exports.handler = async (event, context, callback) => {
  console.log({ event });
  const contactId = event.queryStringParameters.contactId;

  const UserId = event.headers.userid || event.headers.Userid;
  let apiResponse = rds.response;

  let InstanceId = event.headers.instanceid;
  InstanceId = CryptoJS.AES.decrypt(InstanceId, 'awslambda-aes-encryption-key');
  InstanceId = InstanceId.toString(CryptoJS.enc.Utf8);

  let connectClient;

  const response = await rds.getTokenForCrossRoleAccount(UserId);
  console.log({ response });

  if (response?.stsResp) {
    const { stsResp } = response;
    console.log({ stsResp });
    connectClient = new ConnectClient({
      region: response.Region,
      credentials: {
        accessKeyId: stsResp.Credentials.AccessKeyId,
        secretAccessKey: stsResp.Credentials.SecretAccessKey,
        sessionToken: stsResp.Credentials.SessionToken,
      },
    });
    console.log({ connectClient });
  } else {
    console.log('NO CROSS ROLE ACCOUNT FOUND');
    connectClient = new ConnectClient({ region: response?.Region });
  }

  try {
    // Describe contact to get basic contact details
    const describeParams = {
      InstanceId: InstanceId,
      ContactId: contactId
    };
    const describeCommand = new DescribeContactCommand(describeParams);
    const describeResponse = await connectClient.send(describeCommand);
    const contactDetails = describeResponse.Contact;

    // Get custom attributes for the contact
    const attributesParams = {
      InstanceId: InstanceId,
      InitialContactId: contactId
    };
    const attributesCommand = new GetContactAttributesCommand(attributesParams);
    const attributesResponse = await connectClient.send(attributesCommand);
    const customAttributes = attributesResponse.Attributes;

    // Attach custom attributes to contact details
    contactDetails.CustomAttributes = customAttributes;

    apiResponse.statusCode = 200;
    apiResponse.body = JSON.stringify(contactDetails);
    callback(null, apiResponse);
  } catch (error) {
    console.error("Error describing contacts:", error);
    apiResponse.statusCode = 500;
    apiResponse.body = JSON.stringify({ message: "Error describing contacts", error: error.message });
    callback(null, apiResponse);
  }
};

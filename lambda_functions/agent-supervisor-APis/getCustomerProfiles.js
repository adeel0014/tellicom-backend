const { CustomerProfilesClient, SearchProfilesCommand } = require("@aws-sdk/client-customer-profiles");
const Joi = require("rds/node_modules/joi");
const rds = require("rds");

exports.handler = async (event,context,callback) => {
  console.log("Event", event);
  const UserId = event.headers.userid || event.headers.Userid;

  const schema = Joi.object().keys({
    KeyName: Joi.string().required(),
    Values: Joi.string().required(),
    NextToken: Joi.string().allow('')
  });

  const data = JSON.parse(event.body);
  console.log({data});

  const values = schema.validate({...data});
  if (values.error) {
    return rds.apiErrorResponse(callback, rds.apiResponseTypes.ERRORS, rds.apiResponseCodes.UNPROCESSABLE_422, "Invalid payload or header provided.", values.error.details);
  }
  
  // eslint-disable-next-line prefer-const
  const response = rds.response;
  const responseBody = {};
  
  try {
    const client = await getCustomerProfilesClient(UserId);
    const conDB = await rds.createConnectionwithDB(UserId,true);
    const query = `SELECT * FROM  Admin_Configurations_V2 WHERE configName = 'CustomerProfileDomainName'`;
    const result = await rds.getRecordFromRDS(conDB, query, []);
    await rds.endConnection(conDB);
    console.log({result});

    if(result[0]?.value){
      const domainName = result[0].value;
      const params = {
        NextToken: data.NextToken,
        MaxResults: 50,
        DomainName: domainName, 
        KeyName: data.KeyName, 
        Values: [ data.Values ],
        LogicalOperator: "OR",
      };
      console.log({params});
      const command = new SearchProfilesCommand(params);
      const profiles = await client.send(command);
      console.log("Customer Profiles:",profiles);

      if(profiles.Items.length > 0){
        responseBody.Items = profiles.Items;
        if(profiles.NextToken){
          responseBody.NextToken = profiles.NextToken;
        }
        console.log({responseBody});
        response.statusCode = 200;
        response.body = JSON.stringify({responseBody});
      }else{
        response.statusCode = 204;
        response.body = JSON.stringify({message: 'No Customer profile found!'});
      }
    }else{
      response.statusCode = 404;
      response.body = JSON.stringify({message: 'Customer Profile Domain Name not found!'});
    }
  } catch (error) {
    console.log("In Catch",error);
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify({error: error.message || "Internal Server Error"});
    callback(null, response);
  }
  callback(null,response);
};

async function getCustomerProfilesClient(userId) {
  let client;
  try {
    const stsResponse = await rds.getTokenForCrossRoleAccount(userId);
    console.log({stsResponse});
    if (stsResponse?.stsResp) {
      const { stsResp } = stsResponse;
      console.log({ stsResp });
      client = new CustomerProfilesClient({
        region: stsResponse.Region,
        credentials: {
          accessKeyId: stsResp.Credentials.AccessKeyId,
          secretAccessKey: stsResp.Credentials.SecretAccessKey,
          sessionToken: stsResp.Credentials.SessionToken,
        },
      });
    } else {
      console.log('NO CROSS ROLE ACCOUNT FOUND');
      client = new CustomerProfilesClient({ region: stsResponse?.Region });
    }
    return client;
  } catch (error) {
    console.log("Error while getting CustomerProfilesClient", error);
  }
}

const jwt = require("rds/node_modules/jsonwebtoken");

exports.handler = function(event, context, callback) {
  if (!event.authorizationToken) {
    callback("Unauthorized"); // Return a 401 Unauthorized response
  }
  try {
    const token = event.authorizationToken;
    const jwtSecretKey = process.env.JWT_SECRET_KEY;
    const decoded = jwt.verify(token, jwtSecretKey);
    if (decoded) {
      console.log('decoded', decoded)
      callback(null, generatePolicy("user", "Allow", event.methodArn, decoded));
    }
    else {
      callback("Unauthorized");
    }
  }
  catch (err) {
    callback("Unauthorized");
  }
};


// Help function to generate an IAM policy
const generatePolicy = function(principalId, effect, resource, decoded) {
  const authResponse = {};

  authResponse.principalId = principalId;
  if (effect && resource) {
    const policyDocument = {};
    policyDocument.Version = "2012-10-17";
    policyDocument.Statement = [];
    const statementOne = {};
    statementOne.Action = "execute-api:Invoke";
    statementOne.Effect = effect;
    statementOne.Resource = resource;
    policyDocument.Statement[0] = statementOne;
    authResponse.policyDocument = policyDocument;
  }

  // Optional output with custom properties of the String, Number or Boolean type.
  authResponse.context = {
    userName: decoded.userName,
    agentId: decoded.agentId,
    role: decoded.role,
    hierarchyId: decoded.hierarchyId
  };
  return authResponse;
};

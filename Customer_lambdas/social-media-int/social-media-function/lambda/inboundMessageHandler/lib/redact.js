const { ComprehendClient, DetectPiiEntitiesCommand } = require("@aws-sdk/client-comprehend");
const { log } = require('common-util');
let comprehend = new ComprehendClient();
let piiDetectionTypes = process.env.PII_DETECTION_TYPES;
const piiDetectionTypeArray = piiDetectionTypes.split(/[ ,]+/);

const redactPII = async (message) => {

    log.debug(`RedactPII called: ${message}`);
    try {
        let redactedMessage = message;

        const params = {
            Text: message,
            /* required STRING_VALUE */
            LanguageCode: "en" /* Only English (en) is supported as of May 2022 */
            /* possible country codes: en | es | fr | de | it | pt | ar | hi | ja | ko | zh | zh-TW */
        };
        const command = new DetectPiiEntitiesCommand(params);
        const data = await comprehend.send(command);
                    
        log.debug(data); // log successful response from Comprehend
                
        // Get a list of PII entities we care about and put them in a dict with BeginOffset as keys
        let entitiesToRedact = {};
        for (const entity of data.Entities) {
            if (piiDetectionTypeArray.includes(entity.Type)) {
                entitiesToRedact[entity.BeginOffset] = entity
            }                        
        }
        log.debug ("entitiesToRedact: ", entitiesToRedact);
        
        // Create an array of BeginOffsets to allow replacing each entity back to front 
        let beginOffsets = Object.keys(entitiesToRedact).reverse();
        
        // Replace each entity in the message string. 
        beginOffsets.forEach((key) => {
            log.debug("offset: ", key );
            let beginOffset = entitiesToRedact[key].BeginOffset
            let endOffset = entitiesToRedact[key].EndOffset
            let type = entitiesToRedact[key].Type
            redactedMessage = redactedMessage.substr(0,beginOffset) + "<" + type + ">" + redactedMessage.substr(endOffset) 
        });

        log.debug(`final redacted message in comprehend function ${redactedMessage}`);
        return redactedMessage;
    } catch (error) {
        log.error(error, error.stack); // an error occurred
        throw error;
    }
};

module.exports = {
    redactPII
};

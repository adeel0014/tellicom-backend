const rds = require("rds");

const OmniManagedAiApi = {
  omniManaged: 1,
  customerManaged: 0,
}; // const variable for OmniManaged AI API

exports.handler = async (event, context, callback) => {
  let response = [];
  try {
    const sql = `
        SELECT 
          master.id,
          master.AWSCustomerID,
          customer.CompanyName as name,
          master.AISuggestion,
          master.SubscriptionType,
          master.OmniManagedAiApi,
          master.AIFeature,
          master.ContextSummary,
          llm.OmniManaged,
          llm.ApiKey,
          llm.TokenLimit,
          llm.ContextStorage,
          llm.email,
          llm.chat
        FROM Master_Configuration master
        LEFT JOIN OmniCustomerDetails customer ON master.AWSCustomerID = customer.AWSCustomerID
        LEFT JOIN LLMConfiguration llm ON master.AWSCustomerID = llm.AWSCustomerID AND llm.status = 'active'`

    const conDB = await rds.createConnectionwithDB("omningage", false);
    const customerList = await rds.getRecordFromRDS(conDB, sql);
    await rds.endConnection(conDB);

    if (customerList.length > 0) {
      const groupedData = {};

      // Group by customer ID
      for (const item of customerList) {
        const customerId = item.AWSCustomerID;

        if (!groupedData[customerId]) {
          groupedData[customerId] = {
            id: item.id,
            AWSCustomerID: item.AWSCustomerID,
            name: item.name,
            AISuggestion: item.AISuggestion,
            OmniManagedAiApi: item.OmniManagedAiApi,
            AIFeature: item.AIFeature || 0,
            ContextSummary: item.ContextSummary || 0,
            omniManaged: {},
            customerManaged: {},
            channel: {
              email: item.email || 0,
              chat: item.chat || 0
            }
          };
        }

        // Add to omniManaged array
        if (item.OmniManaged === OmniManagedAiApi.omniManaged) {
          groupedData[customerId].omniManaged = {
            ApiKey: item.ApiKey,
            TokenLimit: item.TokenLimit,
            ContextStorage: item.ContextStorage,
          };
        }
        else if (item.OmniManaged === OmniManagedAiApi.customerManaged){
        // Set customerManaged
        groupedData[customerId].customerManaged = {
          ContextStorage: item.ContextStorage,
        };
      }
      }

      response = Object.values(groupedData);
    }
    return rds.apiSuccessResponse(
      callback,
      rds.apiResponseTypes.INFORMATION,
      rds.apiResponseCodes.OK_200,
      "AI suggestion customer list fetched successfully.",
      response
    );
  } catch (error) {
    console.log("Error while fetching AI suggestion customer list:", {
      error,
      event,
    });
    return rds.apiErrorResponse(
      callback,
      rds.apiResponseTypes.EXCEPTION,
      rds.apiResponseCodes.INTERNAL_SERVER_ERROR_500,
      "Internal server error."
    );
  }
};
  
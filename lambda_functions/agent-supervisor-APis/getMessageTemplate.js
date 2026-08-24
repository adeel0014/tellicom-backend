const rds = require("rds");

exports.handler = async (event, context, callback) => {
  context.callbackWaitsForEmptyEventLoop = false;
  console.log("Events:", event);

  const UserId = event.headers.userid || event.headers.Userid;
  const queryParams = event.queryStringParameters;
  console.log({queryParams});
  const { routingProfileId, channel } = queryParams;
  let response = rds.response;

  /////////////////////////////////////////////////////////////////////////////

  let conDB = await rds.createConnectionwithDB(UserId, true);

  let Response = {};
  try {
    let sql = `SELECT DISTINCT TC.Id AS CategoryId, TC.Name AS CategoryName, TC.Type, TM.Id AS MessageId, TM.TemplateMessage AS Message, TM.Title, TM.Description
                   FROM Template_Category TC
                   INNER JOIN Template_Messages TM ON TC.Id = TM.CategoryId
                   LEFT JOIN RoutingProfileTemplateCategories RPC ON TC.Id = RPC.CategoryId
                   WHERE TM.IsDeleted = 0 AND TC.Type = ?`;
    
    if (routingProfileId) {
      sql += ` AND RPC.RoutingProfileId = "${routingProfileId}"`;
    } else if (channel === 'email') {
      sql = `SELECT Id as CategoryId, Name as CategoryName, Type FROM Template_Category where type = 'email' and IsDeleted = 0`;
    }

    console.log({sql});
    const result = await rds.getRecordFromRDS(conDB, sql, [channel]);
    console.log({
      result
    });

    if (result.length > 0) {
      if (channel === 'email' && routingProfileId) {
        const categoriesArray = [];
        const templatesArray = [];
        result.forEach(item => {
          const { CategoryId, CategoryName, Type, MessageId, Message, Title, Description } = item;
          // Create a new category object if it doesn't exist in the categoriesArray
          const category = categoriesArray.find(cat => cat.CategoryId === CategoryId);
          if (!category) {
            categoriesArray.push({
              CategoryId,
              CategoryName,
              Type
            });
          }        
          // Create a new template object and push it to the templatesArray
          templatesArray.push({
            CategoryId,
            MessageId,
            Message,
            Title,
            Description
          });
        });     
        // Sort the categoriesArray by CategoryName
        categoriesArray.sort((a, b) => a.CategoryName.localeCompare(b.CategoryName));      
        // Sort the templatesArray by CategoryId
        templatesArray.sort((a, b) => a.CategoryId - b.CategoryId);       
        Response = {
          categories: categoriesArray,
          templates: templatesArray
        };
      } else if (channel === 'email') {
        let categories = [], categoriesSet = new Set();
        result.forEach(({ CategoryId, CategoryName, Type }) => {
          if (!categoriesSet.has(CategoryId)) {
            categoriesSet.add(CategoryId);
            categories.push({ CategoryId, CategoryName, Type });
          }
        });
        categories.sort((a, b) => a.CategoryName.localeCompare(b.CategoryName));
        Response = categories;
      } else {
        const messagesMap = {};
        result.forEach(item => {
          const { CategoryId, CategoryName, Type, MessageId, Message, Title } = item;
          if (!messagesMap[CategoryId]) {
            messagesMap[CategoryId] = {
              CategoryId,
              CategoryName,
              Type,
              messages: []
            };
          }
          messagesMap[CategoryId].messages.push({
            messageId: MessageId,
            message: Message,
            title: Title
          });
        });
        // Convert messagesMap back to an array
        const finalArray = Object.values(messagesMap);
        finalArray.sort((a, b) => a.CategoryName.localeCompare(b.CategoryName));
        Response = finalArray;
      }

      response.statusCode = 200;
      response.body = JSON.stringify(Response);
    } else if (channel === 'email' && routingProfileId) {
      response.statusCode = 200;
      response.body = JSON.stringify({
        categories: [],
        templates: []
      });
    } else {
      response.statusCode = 200;
      response.body = JSON.stringify([]);
    }
  } catch (error) {
    console.log({
      error
    });
    response.statusCode = error.statusCode ? error.statusCode : 500;
    response.body = JSON.stringify(error);
    console.log({
      response
    });
    callback(null, response);
  } finally {
    await rds.endConnection(conDB);
    callback(null, response);
  }
};
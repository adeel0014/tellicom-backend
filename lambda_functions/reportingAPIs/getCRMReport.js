const rds = require("rds");

exports.handler = async (event, context, callback) => {
  console.log("EVENT", event);

  const UserId = event.headers.userid || event.headers.Userid;
  const source = event.headers.source;

  let Event = typeof event.body === "string" ? JSON.parse(event.body) : event.body;

  const StartDate = Event.start_date || Event.startDate;
  const EndDate = Event.end_date || Event.endDate;
  
  let CallType = Event.contact_type || Event.callTypes || null;
  if (CallType) {
    const callTypeArray = CallType.split(",").filter((type) => type.trim()); // Ensure no empty strings
    if (!callTypeArray.includes("webrtc_api")) {
      callTypeArray.push("webrtc_api");
    }
    CallType = callTypeArray.join(",");
  }

  const CallingNumber = Event.callingNumber || null;
  const FormId = Event.form_id || null;
  const AgentUserId = Event.agent_user_id || Event.agentUserId || null;
  const QueueId = Event.queue_id || null;
  const Page = Event.page || 1;
  const PageSize = Event.page_size || 1000;

  const response = rds.response;
  const conDB = await rds.createConnectionwithDB(UserId, true, source);

  const fields = [StartDate, EndDate, CallType, CallingNumber, FormId, AgentUserId, QueueId];

  let data = [];
  let responseData = { data: [], pagination: { page: Page, page_size: PageSize, total_records: 0, total_pages: 0 } };
  try {
    const sql = `CALL crm_ReportAdmin_Sp(?,?,?,?,?,?,?)`;
    const result = await rds.getRecordFromRDS(conDB, sql, fields);
    console.log("RESULT", result);

    if (!result.length) {
        console.log("No data found");
      return callback(null, {
        status: 204,
        body: result,
      });
    }
    const crmReportData = result[0];

    data = crmReportData.map((item) => {
      const crmFields = {};
      const rawData = typeof item.CRMData === 'string' ? JSON.parse(item.CRMData) : (item.CRMData || []);
      if (Array.isArray(rawData)) {
        rawData.forEach(section => {
          const { sectionId, ...fields } = section;
          Object.entries(fields).forEach(([key, value]) => {
            if (crmFields[key] === undefined || crmFields[key] === 'NA' || crmFields[key] === '') {
              crmFields[key] = value;
            }
          });
        });
      }
      
      // Format date function
      const formatDate = (dateValue) => {
        if (!dateValue) return null;
        const d = new Date(dateValue);
        if (isNaN(d.getTime())) return dateValue;
        
        return `${d.getDate().toString().padStart(2,'0')}-${(d.getMonth()+1).toString().padStart(2,'0')}-${d.getFullYear().toString().slice(-2)} ${d.getHours().toString().padStart(2,'0')}:${d.getMinutes().toString().padStart(2,'0')}:${d.getSeconds().toString().padStart(2,'0')}`;
      };
      
      return {
        ContactId: item.ContactId,
        CreateDate: formatDate(item.CreateDate),
        Channel: item.Channel,
        InitiationMethod: item.InitiationMethod,
        InitiationTimestamp: formatDate(item.InitiationTimestamp),
        DisconnectTimestamp: formatDate(item.DisconnectTimestamp),
        Duration: item.Duration,
        ContactAddress: item.ContactAddress,
        DNIS: item.DNIS,
        ...crmFields
      };
    });

    // Apply pagination
    const totalRecords = data.length;
    const startIndex = (Page - 1) * PageSize;
    const endIndex = startIndex + PageSize;
    const paginatedData = data.slice(startIndex, endIndex);

    responseData = {
      data: paginatedData,
      pagination: {
        page: Page,
        page_size: PageSize,
        total_records: totalRecords,
        total_pages: Math.ceil(totalRecords / PageSize)
      }
    };

    response.statusCode = 200;
    response.body = JSON.stringify(responseData);
    console.log("Total records:", totalRecords, "Page:", Page, "Returned:", paginatedData.length);
    
    // Return success response
    return callback(null, {
      status: 200,
      body: responseData
    });
  } catch (err) {
    console.error("Error during processing:", err);
    return context.fail(
      JSON.stringify({
        status: 501,
        message: "Internal Server Error!",
        body: err,
      })
    );
  } finally {
    try {
      await rds.endConnection(conDB);
      console.log("Connection ended successfully");
    } catch (err) {
      console.error("Error ending connection:", err);
    }
    // Callback with the final response data
    callback(null, {
      status: 200,
      body: responseData
    });
  }
};

/** Lambda to update chat timeout settings ("IDLE" and "DISCONNECT_NONCUSTOMER") 
 * for AGENT and CUSTOMER roles in an Amazon Connect contact flow.
 *
 * Timeout values are passed via environment variables:
 * - customerIdleTimeout
 * - agentIdleTimeout
 * - customerAutoDisconnectTimeout
 * - agentAutoDisconnectTimeout
 * - instanceId (amazon connect instanceId will also be stored in env variable)
 * Requires a valid ContactId from the event input.
 */
const { ConnectClient, UpdateParticipantRoleConfigCommand } = require("@aws-sdk/client-connect");

const client = new ConnectClient();

exports.handler = async (event) => {
  try {
    // Iterate through each record in the event
    console.log('EVENT', JSON.stringify(event));
    // Extract the contact ID from the Lambda event input
    const contactId = event?.Details?.ContactData?.ContactId;
    if (!contactId || typeof contactId !== 'string' || contactId.trim() === '') {
      console.error("Invalid ContactId: ", contactId);
      return {
        statusCode: 400,
        body: JSON.stringify({ error: 'Invalid ContactId: ContactId must be a non-empty string' }),
      };
    }

    // Input for updating the participant role configuration
    const input = {
      InstanceId: process.env.instanceId,
      ContactId: contactId,
      ChannelConfiguration: {
        Chat: {
          ParticipantTimerConfigList: [
            {
              ParticipantRole: "CUSTOMER",
              TimerType: "IDLE",
              TimerValue: {
                ParticipantTimerDurationInMinutes: Number(process.env.customerIdleTimeout), // min 2 minutes, max 480 minutes
              },
            },
            {
              ParticipantRole: "AGENT",
              TimerType: "IDLE",
              TimerValue: {
                ParticipantTimerDurationInMinutes: Number(process.env.agentIdleTimeout),
              },
            },
            {
              ParticipantRole: "AGENT",
              TimerType: "DISCONNECT_NONCUSTOMER",
              TimerValue: {
                ParticipantTimerDurationInMinutes: Number(process.env.agentAutoDisconnectTimeout),
              },
            },
            {
              ParticipantRole: "CUSTOMER",
              TimerType: "DISCONNECT_NONCUSTOMER",
              TimerValue: {
                ParticipantTimerDurationInMinutes: Number(process.env.customerAutoDisconnectTimeout),
              },
            }
          ],
        },
      },
    };

    // Execute the UpdateParticipantRoleConfigCommand
    const command = new UpdateParticipantRoleConfigCommand(input);
    const response = await client.send(command);
    console.log("Update Participant Role Config Response:", response);
    return {
      statusCode: 200,
      body: JSON.stringify({
        message: "Participant role configuration updated successfully",
        response: response,
      }),
    };
  } catch (error) {
    console.error("Error updating participant role configuration:", {error, event});
    return {
      statusCode: 500,
      body: JSON.stringify({ error: 'Internal Server Error' }),
    };
  }
};
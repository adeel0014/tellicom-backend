output "SAVE_METADATA_DLQ" {
  value = jsondecode(data.aws_ssm_parameter.omni_config.value)["SAVE_METADATA_DLQ"]
}

output "EMAIL_BUCKET" {
  value = jsondecode(data.aws_ssm_parameter.omni_config.value)["EMAIL_BUCKET"]
}

output "DATA_BUCKET" {
  value = jsondecode(data.aws_ssm_parameter.omni_config.value)["DATA_BUCKET"]
}

output "LANGUAGE_BUCKET_KEY" {
  value = jsondecode(data.aws_ssm_parameter.omni_config.value)["LANGUAGE_BUCKET_KEY"]
}

output "LOGIN_LOGOUT_SQS_URL" {
  value = jsondecode(data.aws_ssm_parameter.omni_config.value)["SQS_URL"]
}

output "LOGIN_LOGOUT_SNS_ARN" {
  value = jsondecode(data.aws_ssm_parameter.omni_config.value)["SNS_ARN"]
}

output "OMNI_CHAT_TABLE_NAME" {
  value = jsondecode(data.aws_ssm_parameter.omni_config.value)["OMNI_CHAT_TABLE_NAME"]
}

output "INBOUND_EMAIL_SQS_NAME" {
  value = jsondecode(data.aws_ssm_parameter.omni_config.value)["INBOUND_EMAIL_SQS_NAME"]
}
output "ANNOUNCEMENT_SQS_NAME" {
  value = jsondecode(data.aws_ssm_parameter.omni_config.value)["ANNOUNCEMENT_SQS_NAME"]
}

output "OUTBOUND_EMAIL_SQS_NAME" {
  value = jsondecode(data.aws_ssm_parameter.omni_config.value)["OUTBOUND_EMAIL_SQS_NAME"]
}

output "FACEBOOK_CHAT_TABLE" {
  value = jsondecode(data.aws_ssm_parameter.omni_config.value)["FACEBOOK_CHAT_TABLE"]
}

output "WHATSAPP_CHAT_TABLE" {
  value = jsondecode(data.aws_ssm_parameter.omni_config.value)["WHATSAPP_CHAT_TABLE"]
}

output "USERPOOL_ARN" {
  value = jsondecode(data.aws_ssm_parameter.omni_config.value)["USERPOOL_ARN"]
}

output "LIST_CONNECT_RESOURCES_SQS_NAME" {
  value = jsondecode(data.aws_ssm_parameter.omni_config.value)["LIST_CONNECT_RESOURCES_SQS_NAME"]
}

# output "DESCRIBE_CONNECT_RESOURCES_SQS_NAME" {
#   value = jsondecode(data.aws_ssm_parameter.omni_config.value)["DESCRIBE_CONNECT_RESOURCES_SQS_NAME"]
# }

output "SQS_SYNC_CONNECT_USERS_NAME" {
  value = jsondecode(data.aws_ssm_parameter.omni_config.value)["SQS_SYNC_CONNECT_USERS_NAME"]
}

output "DESCRIBE_AND_SAVE_AGENT_HIERARCHY_GROUP" {
  value = jsondecode(data.aws_ssm_parameter.omni_config.value)["DESCRIBE_AND_SAVE_AGENT_HIERARCHY_GROUP"]
}

output "DESCRIBE_AND_SAVE_HOURS_OF_OPERATION" {
  value = jsondecode(data.aws_ssm_parameter.omni_config.value)["DESCRIBE_AND_SAVE_HOURS_OF_OPERATION"]
}

output "DESCRIBE_AND_SAVE_QUEUE_SQS_NAME" {
  value = jsondecode(data.aws_ssm_parameter.omni_config.value)["DESCRIBE_AND_SAVE_QUEUE_SQS_NAME"]
}

output "DESCRIBE_AND_SAVEROUTINGPROFILE_SQS_NAME" {
  value = jsondecode(data.aws_ssm_parameter.omni_config.value)["DESCRIBE_AND_SAVEROUTINGPROFILE_SQS_NAME"]
}

output "AWS_USER_POOLS_ID" {
  value = jsondecode(data.aws_ssm_parameter.omni_config.value)["AWS_USER_POOLS_ID"]
}

output "DESCRIBE_AND_SAVE_USER_SQS_NAME" {
  value = jsondecode(data.aws_ssm_parameter.omni_config.value)["DESCRIBE_AND_SAVE_USER_SQS_NAME"]
}

output "QUICK_CONNECT_SYNC_SQS_URL_NAME" {
  value = jsondecode(data.aws_ssm_parameter.omni_config.value)["QUICK_CONNECT_SYNC_SQS_URL_NAME"]
}

output "ADMIN_AUDIT_LOGS_SQS_NAME" {
  value = jsondecode(data.aws_ssm_parameter.omni_config2.value)["ADMIN_AUDIT_LOGS_SQS_NAME"]
}

output "ELASTICACHE_ENDPOINT" {
  value = jsondecode(data.aws_ssm_parameter.omni_config.value)["ELASTICACHE_ENDPOINT"]
}

output "UPDATE_MESSAGE_STATUS_FIFO_SQS_URL" {
  value = jsondecode(data.aws_ssm_parameter.omni_config2.value)["UPDATE_MESSAGE_STATUS_FIFO_SQS_URL"]
}

output "SEND_MESSAGE_FIFO_SQS_URL" {
  value = jsondecode(data.aws_ssm_parameter.omni_config2.value)["SEND_MESSAGE_FIFO_SQS_URL"]
}

output "UPDATE_MESSAGE_STATUS_FIFO_SQS_NAME" {
  value = jsondecode(data.aws_ssm_parameter.omni_config2.value)["UPDATE_MESSAGE_STATUS_FIFO_SQS_NAME"]
}

output "SEND_MESSAGE_FIFO_SQS_NAME" {
  value = jsondecode(data.aws_ssm_parameter.omni_config2.value)["SEND_MESSAGE_FIFO_SQS_NAME"]
}

output "AI_CONTEXT_SUMMARY_SQS_NAME" {
  value = jsondecode(data.aws_ssm_parameter.omni_config2.value)["AI_CONTEXT_SUMMARY_SQS_NAME"]
}

output "APPSYNC_ID" {
  value = jsondecode(data.aws_ssm_parameter.omni_config2.value)["APPSYNC_ID"]
}

output "APP_SYNC_API_URL" {
  value = jsondecode(data.aws_ssm_parameter.omni_config2.value)["APP_SYNC_API_URL"]
}

output "API_GATEWAY_SQS_ROLE_ARN" {
  value = jsondecode(data.aws_ssm_parameter.omni_config2.value)["API_GATEWAY_SQS_ROLE_ARN"]
}

output "PROCESS_TOKEN_CONSUMPTION_SQS_NAME" {
  value = jsondecode(data.aws_ssm_parameter.omni_config2.value)["PROCESS_TOKEN_CONSUMPTION_SQS_NAME"]
}

output "PROCESS_TOKEN_CONSUMPTION_SQS_URL" {
  value = jsondecode(data.aws_ssm_parameter.omni_config2.value)["PROCESS_TOKEN_CONSUMPTION_SQS_URL"]
}
output "UPLOAD_FILE_TO_GEMINI_FILE_STORE_SQS_NAME" {
  value = jsondecode(data.aws_ssm_parameter.omni_config2.value)["UPLOAD_FILE_TO_GEMINI_FILE_STORE_SQS_NAME"]
}
output "UPLOAD_FILE_TO_GEMINI_FILE_STORE_SQS_URL" {
  value = jsondecode(data.aws_ssm_parameter.omni_config2.value)["UPLOAD_FILE_TO_GEMINI_FILE_STORE_SQS_URL"]
}

output "DELETE_FILE_FROM_GEMINI_FILE_STORE_SQS_NAME" {
  value = jsondecode(data.aws_ssm_parameter.omni_config2.value)["DELETE_FILE_FROM_GEMINI_FILE_STORE_SQS_NAME"]
}
output "DELETE_FILE_FROM_GEMINI_FILE_STORE_SQS_URL" {
  value = jsondecode(data.aws_ssm_parameter.omni_config2.value)["DELETE_FILE_FROM_GEMINI_FILE_STORE_SQS_URL"]
}

output "OMNINGAGE_PURGE_USEREVENTS_SQS_NAME" {
  value = jsondecode(data.aws_ssm_parameter.omni_config2.value)["OMNINGAGE_PURGE_USEREVENTS_SQS_NAME"]
}

output "OMNINGAGE_PURGE_CTR_EVENTS_SQS_NAME" {
  value = jsondecode(data.aws_ssm_parameter.omni_config2.value)["OMNINGAGE_PURGE_CTR_EVENTS_SQS_NAME"]
}


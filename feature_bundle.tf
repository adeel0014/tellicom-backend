module "aws_ssm_parameter" {
  source  = "./modules/parameter_store"
  env     = var.env
  account = var.account

  agent_api_url          = module.omni_connect.api_gateweway_invoke_url
  custom_agent_api_url   = module.omni_connect.custom_agent_api_url
  third_party_url        = module.third_party.api_gateweway_invoke_url
  custom_third_party_url = module.third_party.custom_thirparty_api_url
  ws_url                 = module.omni_connect.api_gatewewayv2_invoke_url
  custom_ws_url          = module.omni_connect.custom_agent_ws_api_url
  master_app_url         = module.master_configurations.api_gateweway_invoke_url
  custom_master_app_url  = module.master_configurations.custom_master_config_api_url
  admin_api_url          = module.omni_admin.api_gateweway_invoke_url
  custom_admin_api_url   = module.omni_admin.custom_admin_api_url
  iq_ws_url              = module.iq_websocket.iq_websocket_invoke_url
  custom_iq_ws_url       = module.iq_websocket.iq_websocket_custom_api_endpoint
  moe_domain_link        = var.moe_domain_link
}

module "aws_secret_manager" {
  source = "./modules/secret_manager"

  env     = var.env
  account = var.account

}

module "omni_connect" {
  source = "./omningage/omni_connect"

  function_name                       = var.function_name
  repository_name                     = var.repository_name
  image_tag                           = var.image_tag
  lambda_role_arn                     = var.lambda_role_arn
  subnet_for_lambda                   = var.subnet_for_lambda
  sg_for_lambda                       = var.sg_for_lambda
  org                                 = var.org
  account                             = var.account
  env                                 = var.env
  create_route_response               = var.create_route_response
  email_bucket_name                   = module.aws_ssm_parameter.EMAIL_BUCKET
  data_bucket_name                    = module.aws_ssm_parameter.DATA_BUCKET
  language_bucket_key                 = module.aws_ssm_parameter.LANGUAGE_BUCKET_KEY
  login_logout_sqs_url                = module.aws_ssm_parameter.LOGIN_LOGOUT_SQS_URL
  outbound_email_sqs_name             = module.aws_ssm_parameter.OUTBOUND_EMAIL_SQS_NAME
  login_logout_sns_arn                = module.aws_ssm_parameter.LOGIN_LOGOUT_SNS_ARN
  save_metadata_sqs_url               = module.aws_ssm_parameter.SAVE_METADATA_DLQ
  jwt_secret_key                      = module.aws_secret_manager.JWT_SECRET_KEY
  omni_chat_table_name                = var.omni_chat_table_name
  release_version                     = var.release_version
  whatsapp_chat_table                 = module.aws_ssm_parameter.WHATSAPP_CHAT_TABLE
  ws_acm_arn                          = var.ws_api_acm_arn
  rest_api_acm_arn                    = var.rest_api_acm_arn
  custom_agent_api_url                = var.custom_agent_api_url
  custom_ws_url                       = var.custom_ws_url
  elasticache_endpoint                = module.aws_ssm_parameter.ELASTICACHE_ENDPOINT
  api_gateway_sqs_role_arn            = module.aws_ssm_parameter.API_GATEWAY_SQS_ROLE_ARN
  update_message_status_fifo_sqs_name = module.aws_ssm_parameter.UPDATE_MESSAGE_STATUS_FIFO_SQS_NAME
  send_message_fifo_sqs_name          = module.aws_ssm_parameter.SEND_MESSAGE_FIFO_SQS_NAME
  appsync_id                          = module.aws_ssm_parameter.APPSYNC_ID
  appsync_url                         = module.aws_ssm_parameter.APP_SYNC_API_URL
}

module "third_party" {
  source = "./omningage/third_party"

  org                             = var.org
  account                         = var.account
  env                             = var.env
  subnet_for_lambda               = var.subnet_for_lambda
  sg_for_lambda                   = var.sg_for_lambda
  lambda_role_arn                 = var.lambda_role_arn
  email_notification_funtion_name = module.omni_connect.email_notification_funtion_name
  email_bucket_name               = module.aws_ssm_parameter.EMAIL_BUCKET
  inbound_email_sqs_name          = module.aws_ssm_parameter.INBOUND_EMAIL_SQS_NAME
  outbound_email_sqs_name         = module.aws_ssm_parameter.OUTBOUND_EMAIL_SQS_NAME
  facebook_chat_table             = module.aws_ssm_parameter.FACEBOOK_CHAT_TABLE
  payshield_access_key            = module.aws_secret_manager.PAYSHIELD_ACCESS_KEY
  payshield_access_secret         = module.aws_secret_manager.PAYSHIELD_ACCESS_SECRET
  whatsapp_chat_table             = module.aws_ssm_parameter.WHATSAPP_CHAT_TABLE
  release_version                 = var.release_version
  rest_api_acm_arn                = var.rest_api_acm_arn
  custom_third_party_url          = var.custom_third_party_url
  elasticache_endpoint            = module.aws_ssm_parameter.ELASTICACHE_ENDPOINT
}

module "iq_websocket" {
  source = "./omningage/iq_websocket"

  org                  = var.org
  account              = var.account
  env                  = var.env
  subnet_for_lambda    = var.subnet_for_lambda
  sg_for_lambda        = var.sg_for_lambda
  lambda_role_arn      = var.lambda_role_arn
  release_version      = var.release_version
  ws_acm_arn           = var.ws_api_acm_arn
  custom_iq_ws_url     = var.custom_iq_ws_url
  elasticache_endpoint = module.aws_ssm_parameter.ELASTICACHE_ENDPOINT
}

module "omni_admin" {
  source = "./omningage/omni_admin"

  org                             = var.org
  account                         = var.account
  env                             = var.env
  subnet_for_lambda               = var.subnet_for_lambda
  sg_for_lambda                   = var.sg_for_lambda
  lambda_role_arn                 = var.lambda_role_arn
  login_logout_sqs_url            = module.aws_ssm_parameter.LOGIN_LOGOUT_SQS_URL
  login_logout_sns_arn            = module.aws_ssm_parameter.LOGIN_LOGOUT_SNS_ARN
  email_bucket_name               = module.aws_ssm_parameter.EMAIL_BUCKET
  userpool_arn                    = module.aws_ssm_parameter.USERPOOL_ARN
  list_connect_resources_sqs_name = module.aws_ssm_parameter.LIST_CONNECT_RESOURCES_SQS_NAME
  agent_websocket_api_endpoint    = replace(module.omni_connect.agent_websocket_api_endpoint, "wss://", "")
  iq_websocket_endpoint           = replace(module.iq_websocket.iq_websocket_api_endpoint, "wss://", "")
  release_version                 = var.release_version
  # describe_connect_resources_sqs_name              = module.aws_ssm_parameter.DESCRIBE_CONNECT_RESOURCES_SQS_NAME
  sqs_sync_connect_users_name                      = module.aws_ssm_parameter.SQS_SYNC_CONNECT_USERS_NAME
  announcement_sqs_name                            = module.aws_ssm_parameter.ANNOUNCEMENT_SQS_NAME
  rest_api_acm_arn                                 = var.rest_api_acm_arn
  custom_admin_api_url                             = var.custom_admin_api_url
  describe_and_save_agent_hierarchy_group_sqs_name = module.aws_ssm_parameter.DESCRIBE_AND_SAVE_AGENT_HIERARCHY_GROUP
  describe_and_save_hours_of_operation_sqs_name    = module.aws_ssm_parameter.DESCRIBE_AND_SAVE_HOURS_OF_OPERATION
  describe_and_save_queue_sqs_name                 = module.aws_ssm_parameter.DESCRIBE_AND_SAVE_QUEUE_SQS_NAME
  describe_and_save_routing_profile_sqs_name       = module.aws_ssm_parameter.DESCRIBE_AND_SAVEROUTINGPROFILE_SQS_NAME
  describe_and_saveuser_sqs_name                   = module.aws_ssm_parameter.DESCRIBE_AND_SAVE_USER_SQS_NAME
  quick_connect_sync_sqs_url_name                  = module.aws_ssm_parameter.QUICK_CONNECT_SYNC_SQS_URL_NAME
  elasticache_endpoint                             = module.aws_ssm_parameter.ELASTICACHE_ENDPOINT
  admin_audit_logs_sqs_name                        = module.aws_ssm_parameter.ADMIN_AUDIT_LOGS_SQS_NAME
  cognito_user_pool_id                             = module.aws_ssm_parameter.AWS_USER_POOLS_ID
  api_gateway_sqs_role_arn                         = module.aws_ssm_parameter.API_GATEWAY_SQS_ROLE_ARN
}


module "master_configurations" {
  source = "./omningage/master_configurations"

  org                        = var.org
  account                    = var.account
  env                        = var.env
  subnet_for_lambda          = var.subnet_for_lambda
  sg_for_lambda              = var.sg_for_lambda
  lambda_role_arn            = var.lambda_role_arn
  release_version            = var.release_version
  rest_api_acm_arn           = var.rest_api_acm_arn
  custom_master_app_url      = var.custom_master_app_url
  elasticache_endpoint       = module.aws_ssm_parameter.ELASTICACHE_ENDPOINT
}

module "data_purge" {
  source = "./omningage/data_purge"

  org                        = var.org
  account                    = var.account
  env                        = var.env
  subnet_for_lambda          = var.subnet_for_lambda
  sg_for_lambda              = var.sg_for_lambda
  lambda_role_arn            = var.lambda_role_arn
  release_version            = var.release_version
  elasticache_endpoint       = module.aws_ssm_parameter.ELASTICACHE_ENDPOINT
  purge_user_events_sqs_name = module.aws_ssm_parameter.OMNINGAGE_PURGE_USEREVENTS_SQS_NAME
  purge_ctr_events_sqs_name  = module.aws_ssm_parameter.OMNINGAGE_PURGE_CTR_EVENTS_SQS_NAME
}


module "omni_ai" {
  source = "./omningage/omni_ai"

  org                                         = var.org
  account                                     = var.account
  env                                         = var.env
  subnet_for_lambda                           = var.subnet_for_lambda
  sg_for_lambda                               = var.sg_for_lambda
  lambda_role_arn                             = var.lambda_role_arn
  release_version                             = var.release_version
  agent_rest_api_id                           = module.omni_connect.api_gateway_rest_api_id
  agent_api_gateway_root_resource_id          = module.omni_connect.api_gateway_root_resource_id
  agent_api_gateway_authorizer                = module.omni_connect.api_gateway_authorizer_id
  agent_api_gateway_execution_arn             = module.omni_connect.api_gateway_execution_arn
  admin_api_gateway_root_resource_id          = module.omni_admin.api_gateway_root_resource_id
  admin_api_gateway_authorizer                = module.omni_admin.api_gateway_authorizer_id
  admin_api_gateway_execution_arn             = module.omni_admin.api_gateway_execution_arn
  admin_rest_api_id                           = module.omni_admin.api_gateway_rest_api_id
  elasticache_endpoint                        = module.aws_ssm_parameter.ELASTICACHE_ENDPOINT
  process_token_consumption_sqs_name          = module.aws_ssm_parameter.PROCESS_TOKEN_CONSUMPTION_SQS_NAME
  process_token_consumption_sqs_url           = module.aws_ssm_parameter.PROCESS_TOKEN_CONSUMPTION_SQS_URL
  delete_file_from_gemini_file_store_sqs_name = module.aws_ssm_parameter.DELETE_FILE_FROM_GEMINI_FILE_STORE_SQS_NAME
  delete_file_from_gemini_file_store_sqs_url  = module.aws_ssm_parameter.DELETE_FILE_FROM_GEMINI_FILE_STORE_SQS_URL
  upload_file_to_gemini_file_store_sqs_name   = module.aws_ssm_parameter.UPLOAD_FILE_TO_GEMINI_FILE_STORE_SQS_NAME
  upload_file_to_gemini_file_store_sqs_url    = module.aws_ssm_parameter.UPLOAD_FILE_TO_GEMINI_FILE_STORE_SQS_URL
  ai_context_summary_sqs_name                 = module.aws_ssm_parameter.AI_CONTEXT_SUMMARY_SQS_NAME
  api_gateway_sqs_role_arn                    = module.aws_ssm_parameter.API_GATEWAY_SQS_ROLE_ARN
  appsync_url                                 = module.aws_ssm_parameter.APP_SYNC_API_URL
  admin_audit_logs_sqs_name                         = module.aws_ssm_parameter.ADMIN_AUDIT_LOGS_SQS_NAME
}


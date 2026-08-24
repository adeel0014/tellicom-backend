data "aws_region" "current" {}
data "aws_caller_identity" "current" {}


#################################################################### EMAIL ########################################################################################## 

module "get_email_v2" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-thirdparty-apis-images"
  image_tag         = "getemailv2-${var.release_version}"
  function_name     = "thirdparty-getemailv2"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  lambda_timeout    = 30
  env               = var.env
  org               = var.org
  account           = var.account

  env_vars = {
    EmailBucketV2     = var.email_bucket_name
    EmailFetchLimit     = var.email_fetch_limit
    InboundSqsEmailV2 = "https://sqs.${data.aws_region.current.name}.amazonaws.com/${data.aws_caller_identity.current.account_id}/${var.inbound_email_sqs_name}"
    cacheURL          = var.elasticache_endpoint
  }
}

module "get_email_v2_trigger" {
  source = "../../modules/event_bridge"

  env                  = var.env
  org                  = var.org
  account              = var.account
  event_name           = "getEmailV2"
  schedule_expression  = "rate(1 minute)"
  lambda_function_arn  = module.get_email_v2.lambda_function_arn
  lambda_function_name = module.get_email_v2.lambda_function_name
  depends_on           = [module.get_email_v2]
}

module "process-email_v2" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-thirdparty-apis-images"
  image_tag         = "processemailv2-${var.release_version}"
  function_name     = "thirdparty-processemailv2"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  lambda_timeout    = 300
  env               = var.env
  org               = var.org
  account           = var.account

  env_vars = {
    NotificationEmailV2 = var.email_notification_funtion_name #module.omni_connect.email_notification_funtion_name
    outboundSqsEmailV2  = "https://sqs.${data.aws_region.current.name}.amazonaws.com/${data.aws_caller_identity.current.account_id}/${var.outbound_email_sqs_name}"
    cacheURL            = var.elasticache_endpoint
  }
}

resource "aws_lambda_event_source_mapping" "inbound_email_sqs" {
  event_source_arn = "arn:aws:sqs:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:${var.inbound_email_sqs_name}"
  enabled          = true
  function_name    = module.process-email_v2.lambda_function_arn
  batch_size       = 10
  depends_on       = [module.process-email_v2]
}

module "get_email_stats" {
  source = "../../modules/lambda_function"

  repository_name        = "${var.org}-${var.account}-${var.env}-thirdparty-apis-images"
  image_tag              = "getemailstats-${var.release_version}"
  function_name          = "thirdparty-getemailstats"
  lambda_role_arn        = var.lambda_role_arn
  maximum_retry_attempts = 0
  subnet_for_lambda      = var.subnet_for_lambda
  sg_for_lambda          = var.sg_for_lambda
  env                    = var.env
  org                    = var.org
  account                = var.account

  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "get_email_stats_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.third_party_apis.id
  http_method                  = "POST"
  lambda_function_invoke_arn   = module.get_email_stats.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.email_stats_resource.id
  lambda_function_name         = module.get_email_stats.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.third_party_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
}

module "get_email_conversation" {
  source = "../../modules/lambda_function"

  repository_name        = "${var.org}-${var.account}-${var.env}-thirdparty-apis-images"
  image_tag              = "getemailconversation-${var.release_version}"
  function_name          = "thirdparty-getemailconversation"
  lambda_role_arn        = var.lambda_role_arn
  lambda_timeout         = 20
  maximum_retry_attempts = 0
  subnet_for_lambda      = var.subnet_for_lambda
  sg_for_lambda          = var.sg_for_lambda
  env                    = var.env
  org                    = var.org
  account                = var.account

  env_vars = {
    EmailBucketV2 = var.email_bucket_name
    cacheURL      = var.elasticache_endpoint
  }
}

module "get_email_conversation_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.third_party_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_email_conversation.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.get_email_conversation_resource.id
  lambda_function_name       = module.get_email_conversation.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.third_party_apis.execution_arn
  create_options_method      = true
}

module "update_email_thread_status" {
  source = "../../modules/lambda_function"

  repository_name        = "${var.org}-${var.account}-${var.env}-thirdparty-apis-images"
  image_tag              = "updateemailthreadstatus-${var.release_version}"
  function_name          = "thirdparty-updateemailthread"
  lambda_role_arn        = var.lambda_role_arn
  maximum_retry_attempts = 0
  subnet_for_lambda      = var.subnet_for_lambda
  sg_for_lambda          = var.sg_for_lambda
  env                    = var.env
  org                    = var.org
  account                = var.account

  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "update_email_thread_status_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.third_party_apis.id
  http_method                = "PUT"
  lambda_function_invoke_arn = module.update_email_thread_status.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.update_email_thread_status_resource.id
  lambda_function_name       = module.update_email_thread_status.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.third_party_apis.execution_arn
  create_options_method      = true
}


# module "get_weekly_avg_email_stats" {
#   source = "../../modules/lambda_function"

#   repository_name        = "${var.org}-${var.account}-${var.env}-thirdparty-apis-images"
#   image_tag              = "getweeklyavgemailstats-${var.release_version}"
#   function_name          = "thirdparty-getweeklyavgemailstats"
#   lambda_role_arn        = var.lambda_role_arn
#   maximum_retry_attempts = 0
#   subnet_for_lambda      = var.subnet_for_lambda
#   sg_for_lambda          = var.sg_for_lambda
#   env                    = var.env
#   org                    = var.org
#   account                = var.account
# }

# module "get_weekly_avg_email_stats_api" {
#   source = "../../modules/api_gateway"

#   rest_api_id                  = aws_api_gateway_rest_api.third_party_apis.id
#   http_method                  = "POST"
#   lambda_function_invoke_arn   = module.get_weekly_avg_email_stats.lambda_function_invoke_arn
#   resource_id                  = aws_api_gateway_resource.weekly_avg_email_stats_resource.id
#   lambda_function_name         = module.get_weekly_avg_email_stats.lambda_function_name
#   execution_arn                = aws_api_gateway_rest_api.third_party_apis.execution_arn
#   create_options_method        = true
#   api_gateway_integration_type = "AWS"
# }

#################################################################### Facebook ##########################################################################################

module "verify_facebook_webhook" {
  source = "../../modules/lambda_function"

  repository_name        = "${var.org}-${var.account}-${var.env}-thirdparty-apis-images"
  image_tag              = "verifyfacebookwebhook-${var.release_version}"
  function_name          = "thirdparty-verifyfacebookwebhook"
  lambda_role_arn        = var.lambda_role_arn
  maximum_retry_attempts = 0
  subnet_for_lambda      = []
  sg_for_lambda          = []
  env                    = var.env
  org                    = var.org
  account                = var.account

  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "verify_facebook_webhook_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.third_party_apis.id
  http_method                  = "GET"
  lambda_function_invoke_arn   = module.verify_facebook_webhook.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.facebook_webhook_resource.id
  lambda_function_name         = module.verify_facebook_webhook.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.third_party_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
}

module "send_fb_message" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-thirdparty-apis-images"
  image_tag         = "sendfbmessagedev-${var.release_version}"
  function_name     = "thirdparty-sendfbmessagedev"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account

  env_vars = {
    CHAT_DATA_TABLE = var.facebook_chat_table
    cacheURL        = var.elasticache_endpoint
  }
}

module "send_fb_message_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.third_party_apis.id
  http_method                  = "POST"
  lambda_function_invoke_arn   = module.send_fb_message.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.facebook_sendmessage_resource.id
  lambda_function_name         = module.send_fb_message.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.third_party_apis.execution_arn
  api_gateway_integration_type = "AWS"
  create_options_method        = true
}

module "facebook_webhook" {
  source = "../../modules/lambda_function"

  repository_name        = "${var.org}-${var.account}-${var.env}-thirdparty-apis-images"
  image_tag              = "facebookwebhook-${var.release_version}"
  function_name          = "thirdparty-facebookwebhook"
  lambda_role_arn        = var.lambda_role_arn
  maximum_retry_attempts = 0
  subnet_for_lambda      = var.subnet_for_lambda
  sg_for_lambda          = var.sg_for_lambda
  env                    = var.env
  org                    = var.org
  account                = var.account

  env_vars = {
    TableName    = var.facebook_chat_table
    FunctionName = module.facebook_chat_flow.lambda_function_name
    cacheURL     = var.elasticache_endpoint
  }

  depends_on = [module.facebook_chat_flow]
}

module "facebook_webhook_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.third_party_apis.id
  http_method                  = "POST"
  lambda_function_invoke_arn   = module.facebook_webhook.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.facebook_webhook_resource.id
  lambda_function_name         = module.facebook_webhook.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.third_party_apis.execution_arn
  api_gateway_integration_type = "AWS"
  create_options_method        = false
}



module "facebook_chat_flow" {
  source = "../../modules/lambda_function"

  repository_name        = "${var.org}-${var.account}-${var.env}-thirdparty-apis-images"
  image_tag              = "facebookchatflow-${var.release_version}"
  function_name          = "thirdparty-facebookchatflow"
  lambda_role_arn        = var.lambda_role_arn
  maximum_retry_attempts = 0
  subnet_for_lambda      = var.subnet_for_lambda
  sg_for_lambda          = var.sg_for_lambda
  env                    = var.env
  org                    = var.org
  account                = var.account
  env_vars = {
    CHAT_DATA_TABLE = var.facebook_chat_table
    FunctionName    = module.send_fb_message.lambda_function_name
    cacheURL        = var.elasticache_endpoint
  }

  depends_on = [module.send_fb_message]
}

module "destroy_facebook_chat" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-thirdparty-apis-images"
  image_tag         = "destroyfacebookchat-${var.release_version}"
  function_name     = "thirdparty-destroyfacebookchat"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account

  env_vars = {
    CHAT_DATA_TABLE = var.facebook_chat_table
    ENV             = var.env
    REGION          = data.aws_region.current.name
    cacheURL        = var.elasticache_endpoint
  }

  depends_on = [module.facebook_chat_flow]
}

module "destroy_facebook_chat_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.third_party_apis.id
  http_method                = "DELETE"
  lambda_function_invoke_arn = module.destroy_facebook_chat.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.facebook_resource.id
  lambda_function_name       = module.destroy_facebook_chat.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.third_party_apis.execution_arn
  create_options_method      = true
}

################################################# PayShield #############################################################################################


module "sequence_shift_end_session" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-thirdparty-apis-images"
  image_tag         = "sequenceshiftendsession-${var.release_version}"
  function_name     = "thirdparty-sequenceshiftendsession"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account

  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "sequence_shift_end_session_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.third_party_apis.id
  http_method                  = "DELETE"
  lambda_function_invoke_arn   = module.sequence_shift_end_session.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.sequenceshift_resource.id
  lambda_function_name         = module.sequence_shift_end_session.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.third_party_apis.execution_arn
  api_gateway_integration_type = "AWS"
  create_options_method        = true
}

module "get_all_user_from_sequence_shift" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-thirdparty-apis-images"
  image_tag         = "getalluserfromsequenceshift-${var.release_version}"
  function_name     = "thirdparty-sequenceshiftusers"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account

  env_vars = {
    payshieldAccessKey    = var.payshield_access_key
    payshieldAccessSecret = var.payshield_access_secret
    cacheURL              = var.elasticache_endpoint
  }
}

module "get_all_user_from_sequence_shift_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.third_party_apis.id
  http_method                  = "POST"
  lambda_function_invoke_arn   = module.get_all_user_from_sequence_shift.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.sequenceshift_resource.id
  lambda_function_name         = module.get_all_user_from_sequence_shift.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.third_party_apis.execution_arn
  api_gateway_integration_type = "AWS"
  create_options_method        = false
}

################################################# Whatsapp #############################################################################################


module "whatsapp_send_message" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-thirdparty-apis-images"
  image_tag         = "whatsappsendmessage-${var.release_version}"
  function_name     = "thirdparty-whatsappSendMessage"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    CHAT_DATA_TABLE = var.whatsapp_chat_table
    cacheURL        = var.elasticache_endpoint
  }
}

module "whatsapp_send_message_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.third_party_apis.id
  http_method                  = "POST"
  lambda_function_invoke_arn   = module.whatsapp_send_message.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.whatsappsendmessage_resource.id
  lambda_function_name         = module.whatsapp_send_message.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.third_party_apis.execution_arn
  api_gateway_integration_type = "AWS"
  create_options_method        = true
}

module "whatsapp_initiate_chat" {
  source = "../../modules/lambda_function"

  repository_name        = "${var.org}-${var.account}-${var.env}-thirdparty-apis-images"
  image_tag              = "whatsappinitiatechat-${var.release_version}"
  function_name          = "thirdparty-whatsappinitiatechat"
  maximum_retry_attempts = 0
  lambda_role_arn        = var.lambda_role_arn
  subnet_for_lambda      = var.subnet_for_lambda
  sg_for_lambda          = var.sg_for_lambda
  env                    = var.env
  org                    = var.org
  account                = var.account

  env_vars = {
    CHAT_DATA_TABLE   = var.whatsapp_chat_table
    sendMessageLambda = module.whatsapp_send_message.lambda_function_name
    REGION            = data.aws_region.current.name
    cacheURL          = var.elasticache_endpoint
  }

}

module "whatsapp_webhook" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-thirdparty-apis-images"
  image_tag         = "whatsappwebhook-${var.release_version}"
  function_name     = "thirdparty-whatsappwebhook"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account

  env_vars = {
    CHAT_DATA_TABLE    = var.whatsapp_chat_table
    initiateChatLambda = module.whatsapp_initiate_chat.lambda_function_name
    cacheURL           = var.elasticache_endpoint
  }

}

module "whatsapp_webhook_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.third_party_apis.id
  http_method                  = "POST"
  lambda_function_invoke_arn   = module.whatsapp_webhook.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.whatsappwebhook_resource.id
  lambda_function_name         = module.whatsapp_webhook.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.third_party_apis.execution_arn
  api_gateway_integration_type = "AWS"
  create_options_method        = true
}

module "register_whatsapp_api_key" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-thirdparty-apis-images"
  image_tag         = "registerwhatsappapikey-${var.release_version}"
  function_name     = "thirdparty-registerWhatsappAPIKey"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account

  env_vars = {
    webhookURL = "${aws_api_gateway_stage.third_party_apis.invoke_url}/whatsappwebhook"
    cacheURL   = var.elasticache_endpoint
  }
}

################################################# API Gateway Deployment #############################################################################################

resource "aws_api_gateway_deployment" "third_party_apis" {
  rest_api_id = aws_api_gateway_rest_api.third_party_apis.id
  description = "Deployment for thirdparty API"
  depends_on = [
    module.verify_facebook_webhook_api,
    module.send_fb_message_api,
    module.destroy_facebook_chat_api,
    module.sequence_shift_end_session_api,
    module.get_all_user_from_sequence_shift_api,
    module.whatsapp_send_message_api,
    module.whatsapp_webhook_api
  ]
  triggers = {
    redeployment = sha1(jsonencode([
      module.verify_facebook_webhook_api,
      module.send_fb_message_api,
      module.destroy_facebook_chat_api,
      module.sequence_shift_end_session_api,
      module.get_all_user_from_sequence_shift_api,
      module.whatsapp_send_message_api,
      module.whatsapp_webhook_api
    ]))
  }

  lifecycle {
    create_before_destroy = true
  }

}

resource "aws_api_gateway_domain_name" "third_party_apis" {
  domain_name     = var.custom_third_party_url
  certificate_arn = var.rest_api_acm_arn
  security_policy = "TLS_1_2"

  endpoint_configuration {
    types = ["EDGE"]
  }
}

resource "aws_api_gateway_base_path_mapping" "third_party_apis" {
  api_id      = aws_api_gateway_rest_api.third_party_apis.id
  stage_name  = aws_api_gateway_stage.third_party_apis.stage_name
  domain_name = aws_api_gateway_domain_name.third_party_apis.domain_name
}

resource "aws_api_gateway_stage" "third_party_apis" {
  rest_api_id   = aws_api_gateway_rest_api.third_party_apis.id
  stage_name    = var.env
  deployment_id = aws_api_gateway_deployment.third_party_apis.id
  depends_on    = [aws_api_gateway_deployment.third_party_apis]
}
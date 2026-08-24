module "get_history" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-omni-chat-apis-images"
  image_tag         = "gethistory-${var.release_version}"
  function_name     = "omnichat-gethistory"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account

  env_vars = {
    TableName = var.omni_chat_table_name
    cacheURL  = var.elasticache_endpoint

  }
}

module "get_history_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                  = "GET"
  lambda_function_invoke_arn   = module.get_history.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.omnichat_resource.id
  lambda_function_name         = module.get_history.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "CUSTOM"
  authorizer_id                = aws_api_gateway_authorizer.agent-auth-api.id
}

module "send_message" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-omni-chat-apis-images"
  image_tag         = "sendmessage-${var.release_version}"
  function_name     = "omnichat-sendmessage"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account

  env_vars = {
    appSyncUrl = var.appsync_url
    region     = "${data.aws_region.current.name}"
    cacheURL   = var.elasticache_endpoint
  }
}


resource "aws_lambda_event_source_mapping" "send_message_fifo_sqs" {
  event_source_arn = "arn:aws:sqs:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:${var.send_message_fifo_sqs_name}"
  enabled          = true
  function_name    = module.send_message.lambda_function_arn
  batch_size       = 10
  depends_on       = [module.send_message]
}

module "send_message_api_gateway" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                  = "POST"
  lambda_function_invoke_arn   = "arn:aws:apigateway:${data.aws_region.current.name}:sqs:path//${data.aws_caller_identity.current.account_id}/${var.send_message_fifo_sqs_name}"
  resource_id                  = aws_api_gateway_resource.omnichat_resource.id
  lambda_function_name         = ""
  execution_arn                = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  credentials                  = true
  api_gateway_integration_type = "AWS"
  add_request_parameters       = true
  request_parameters = {
    "integration.request.header.Content-Type" = "'application/x-www-form-urlencoded'"
  }
  api_gateway_role_arn  = var.api_gateway_sqs_role_arn
  create_options_method = false
}

# module "send_message_api" {
#   source = "../../modules/api_gateway"

#   rest_api_id                  = aws_api_gateway_rest_api.agent_auth_apis.id
#   http_method                  = "POST"
#   lambda_function_invoke_arn   = module.send_message.lambda_function_invoke_arn
#   resource_id                  = aws_api_gateway_resource.omnichat_resource.id
#   lambda_function_name         = module.send_message.lambda_function_name
#   execution_arn                = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
#   api_gateway_integration_type = "AWS"
#   create_options_method        = false
#   authorization_type           = "CUSTOM"
#   authorizer_id                = aws_api_gateway_authorizer.agent-auth-api.id
# }

module "update_message_status" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-omni-chat-apis-images"
  image_tag         = "updatemessagestatus-${var.release_version}"
  function_name     = "omnichat-updatemessagestatus"
  lambda_timeout    = 30
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account

  env_vars = {
    appSyncUrl = var.appsync_url
    region     = "${data.aws_region.current.name}"
    cacheURL   = var.elasticache_endpoint
  }
}

resource "aws_lambda_event_source_mapping" "update_message_status_fifo_sqs" {
  event_source_arn = "arn:aws:sqs:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:${var.update_message_status_fifo_sqs_name}"
  enabled          = true
  function_name    = module.update_message_status.lambda_function_arn
  batch_size       = 10
  depends_on       = [module.update_message_status]
}

module "update_message_api_gateway" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                  = "PATCH"
  lambda_function_invoke_arn   = "arn:aws:apigateway:${data.aws_region.current.name}:sqs:path//${data.aws_caller_identity.current.account_id}/${var.update_message_status_fifo_sqs_name}"
  resource_id                  = aws_api_gateway_resource.omnichat_messagestatus_resource.id
  lambda_function_name         = ""
  execution_arn                = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  credentials                  = true
  api_gateway_integration_type = "AWS"
  add_request_parameters       = true
  request_parameters = {
    "integration.request.header.Content-Type" = "'application/x-www-form-urlencoded'"
  }
  api_gateway_role_arn  = var.api_gateway_sqs_role_arn
  create_options_method = true
}

# module "update_message_status_api" {
#   source = "../../modules/api_gateway"

#   rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
#   http_method                = "PATCH"
#   lambda_function_invoke_arn = module.update_message_status.lambda_function_invoke_arn
#   resource_id                = aws_api_gateway_resource.omnichat_messagestatus_resource.id
#   lambda_function_name       = module.update_message_status.lambda_function_name
#   execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
#   create_options_method      = true
#   authorization_type         = "CUSTOM"
#   authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

# }

module "get_chat_interactions" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-omni-chat-apis-images"
  image_tag         = "getchatinteractions-${var.release_version}"
  function_name     = "omnichat-getchatinteractions"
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

module "get_chat_interactions_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_chat_interactions.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.get_chat_interactions_resource.id
  lambda_function_name       = module.get_chat_interactions.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

module "generate_appsync_api_key" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-omni-chat-apis-images"
  image_tag         = "generateappsyncapikey-${var.release_version}"
  function_name     = "generate_appsync_api_key"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    cacheURL  = var.elasticache_endpoint
    appSyncId = var.appsync_id
  }
}

module "generate_appsync_api_key_trigger" {
  source = "../../modules/event_bridge"

  env                  = var.env
  org                  = var.org
  account              = var.account
  event_name           = "generate_appsync_api_key"
  schedule_expression  = "cron(0 0 * * ? *)"
  lambda_function_arn  = module.generate_appsync_api_key.lambda_function_arn
  lambda_function_name = module.generate_appsync_api_key.lambda_function_name
  depends_on           = [module.generate_appsync_api_key]
}

module "create_group" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-omni-chat-apis-images"
  image_tag         = "creategroup-${var.release_version}"
  function_name     = "omnichat-creategroup"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account

  env_vars = {
    appSyncUrl = var.appsync_url
    region     = "${data.aws_region.current.name}"
    cacheURL   = var.elasticache_endpoint
  }
}

module "create_group_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.create_group.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.omnichat_group_resource.id
  lambda_function_name       = module.create_group.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

module "update_group" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-omni-chat-apis-images"
  image_tag         = "updategroup-${var.release_version}"
  function_name     = "omnichat-updategroup"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account

  env_vars = {
    appSyncUrl = var.appsync_url
    region     = "${data.aws_region.current.name}"
    cacheURL   = var.elasticache_endpoint
  }
}

module "update_group_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "PATCH"
  lambda_function_invoke_arn = module.update_group.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.omnichat_group_chatid_resource.id
  lambda_function_name       = module.update_group.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

module "manage_participants" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-omni-chat-apis-images"
  image_tag         = "manageparticipants-${var.release_version}"
  function_name     = "omnichat-manageparticipants"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account

  env_vars = {
    appSyncUrl = var.appsync_url
    region     = "${data.aws_region.current.name}"
    cacheURL   = var.elasticache_endpoint
  }
}

module "manage_participants_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "PATCH"
  lambda_function_invoke_arn = module.manage_participants.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.omnichat_group_participants_resource.id
  lambda_function_name       = module.manage_participants.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

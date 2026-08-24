resource "aws_apigatewayv2_api" "agent_websocket" {
  name                       = "${var.org}-${var.account}-${var.env}-agent-websocket-001"
  protocol_type              = "WEBSOCKET"
  route_selection_expression = "$request.body.action"
}

resource "aws_api_gateway_domain_name" "agent_websocket" {
  domain_name              = var.custom_ws_url
  regional_certificate_arn = var.ws_acm_arn
  security_policy          = "TLS_1_2"

  endpoint_configuration {
    types = ["REGIONAL"]
  }
}

resource "aws_apigatewayv2_api_mapping" "agent_websocket" {
  api_id      = aws_apigatewayv2_api.agent_websocket.id
  stage       = aws_apigatewayv2_stage.agent_websocket.id
  domain_name = aws_api_gateway_domain_name.agent_websocket.id
}

module "websocket_connect" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-websocket-apis-images"
  image_tag         = "connect-${var.release_version}"
  function_name     = "websocket-connect-ecr"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    env      = var.env
    cacheURL = var.elasticache_endpoint
  }
}

module "agent_websocket_connect_method" {
  source = "../../modules/api_gateway_v2"

  websocket_id          = aws_apigatewayv2_api.agent_websocket.id
  lambda_function_arn   = module.websocket_connect.lambda_function_invoke_arn
  env                   = var.env
  org                   = var.org
  account               = var.account
  function_name         = module.websocket_connect.lambda_function_name
  create_route_response = false
  route_key             = "$connect"
}

module "getNotifications_websocket" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-websocket-apis-images"
  image_tag         = "getnotifications-${var.release_version}"
  function_name     = "websocket-getnotification-ecr"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    env      = var.env
    cacheURL = var.elasticache_endpoint
  }

}

module "agent_websocket_getnotification_method" {
  source = "../../modules/api_gateway_v2"

  websocket_id          = aws_apigatewayv2_api.agent_websocket.id
  lambda_function_arn   = module.getNotifications_websocket.lambda_function_invoke_arn
  env                   = var.env
  org                   = var.org
  account               = var.account
  function_name         = module.getNotifications_websocket.lambda_function_name
  route_key             = "getNotifications"
  create_route_response = true
}

module "disconnect_websocket" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-websocket-apis-images"
  image_tag         = "disconnect-${var.release_version}"
  function_name     = "websocket-disconnect-ecr"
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

module "agent_websocket_disconnect_method" {
  source = "../../modules/api_gateway_v2"

  websocket_id          = aws_apigatewayv2_api.agent_websocket.id
  lambda_function_arn   = module.disconnect_websocket.lambda_function_invoke_arn
  env                   = var.env
  org                   = var.org
  account               = var.account
  route_key             = "$disconnect"
  function_name         = module.disconnect_websocket.lambda_function_name
  create_route_response = false
}

module "default_websocket" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-websocket-apis-images"
  image_tag         = "default-${var.release_version}"
  function_name     = "websocket-default-ecr"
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

module "agent_websocket_default_method" {
  source = "../../modules/api_gateway_v2"

  websocket_id          = aws_apigatewayv2_api.agent_websocket.id
  lambda_function_arn   = module.default_websocket.lambda_function_invoke_arn
  env                   = var.env
  org                   = var.org
  account               = var.account
  function_name         = module.default_websocket.lambda_function_name
  route_key             = "$default"
  create_route_response = false
}

module "csrd_publishagentannouncment_websocket" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-websocket-apis-images"
  image_tag         = "publishagentannouncment-${var.release_version}"
  function_name     = "websocket-publishagentannouncment"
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

module "agent_websocket_csrd_publishagentannouncment_method" {
  source = "../../modules/api_gateway_v2"

  websocket_id          = aws_apigatewayv2_api.agent_websocket.id
  lambda_function_arn   = module.csrd_publishagentannouncment_websocket.lambda_function_invoke_arn
  env                   = var.env
  org                   = var.org
  account               = var.account
  route_key             = "getAnnouncements"
  function_name         = module.csrd_publishagentannouncment_websocket.lambda_function_name
  create_route_response = true
}

resource "aws_apigatewayv2_deployment" "aws_apigatewayv2_deployment" {
  api_id      = aws_apigatewayv2_api.agent_websocket.id
  description = "Deployment for agent websocket API"
  depends_on = [
    module.websocket_connect,
    module.agent_websocket_connect_method,
    module.getNotifications_websocket,
    module.agent_websocket_getnotification_method,
    module.disconnect_websocket,
    module.agent_websocket_disconnect_method,
    module.default_websocket,
    module.agent_websocket_default_method,
    module.csrd_publishagentannouncment_websocket,
    module.agent_websocket_csrd_publishagentannouncment_method,
  ]
}


resource "aws_apigatewayv2_stage" "agent_websocket" {
  api_id        = aws_apigatewayv2_api.agent_websocket.id
  name          = var.env
  deployment_id = aws_apigatewayv2_deployment.aws_apigatewayv2_deployment.id
}

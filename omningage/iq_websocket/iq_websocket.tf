resource "aws_apigatewayv2_api" "iq_websocket" {
  name                       = "${var.org}-${var.account}-${var.env}-iq-websocket-001"
  protocol_type              = "WEBSOCKET"
  route_selection_expression = "$request.body.action"
}

resource "aws_api_gateway_domain_name" "iq_websocket" {
  domain_name              = var.custom_iq_ws_url
  regional_certificate_arn = var.ws_acm_arn
  security_policy          = "TLS_1_2"

  endpoint_configuration {
    types = ["REGIONAL"]
  }
}


module "iq_websocket_connect" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-iq-websocket-apis-images"
  image_tag         = "connect-${var.release_version}"
  function_name     = "iq_websocket-connect"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    FunctionName = module.get_connection_id.lambda_function_name
    cacheURL     = var.elasticache_endpoint
  }
}

module "iq_websocket_connect_method" {
  source = "../../modules/api_gateway_v2"

  websocket_id          = aws_apigatewayv2_api.iq_websocket.id
  lambda_function_arn   = module.iq_websocket_connect.lambda_function_invoke_arn
  env                   = var.env
  org                   = var.org
  account               = var.account
  function_name         = module.iq_websocket_connect.lambda_function_name
  create_route_response = false
  route_key             = "$connect"
}

######################################### Disconnect ####################################################

module "iq_websocket_disconnect" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-iq-websocket-apis-images"
  image_tag         = "disconnect-${var.release_version}"
  function_name     = "iq_websocket-disconnect"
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

module "iq_websocket_disconnect_method" {
  source = "../../modules/api_gateway_v2"

  websocket_id          = aws_apigatewayv2_api.iq_websocket.id
  lambda_function_arn   = module.iq_websocket_disconnect.lambda_function_invoke_arn
  env                   = var.env
  org                   = var.org
  account               = var.account
  function_name         = module.iq_websocket_disconnect.lambda_function_name
  route_key             = "$disconnect"
  create_route_response = false
}

#################################### default #############################
module "default_iq_websocket" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-iq-websocket-apis-images"
  image_tag         = "default-${var.release_version}"
  function_name     = "iq_websocket-default"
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

module "iq_websocket_default_method" {
  source = "../../modules/api_gateway_v2"

  websocket_id          = aws_apigatewayv2_api.iq_websocket.id
  lambda_function_arn   = module.default_iq_websocket.lambda_function_invoke_arn
  env                   = var.env
  org                   = var.org
  account               = var.account
  route_key             = "$default"
  function_name         = module.default_iq_websocket.lambda_function_name
  create_route_response = false
}


###################### GET_CONNECTION_ID #############################
module "get_connection_id" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-iq-websocket-apis-images"
  image_tag         = "getconnectionid-${var.release_version}"
  function_name     = "iq_websocket-getconnectionid"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    DomainName = replace(aws_apigatewayv2_api.iq_websocket.api_endpoint, "wss://", "")
    Stage      = var.env
    cacheURL   = var.elasticache_endpoint
  }
}



###################### deployment #############################

resource "aws_apigatewayv2_deployment" "aws_apigatewayv2_deployment" {
  api_id      = aws_apigatewayv2_api.iq_websocket.id
  description = "Deployment for agent websocket API"
  depends_on = [
    module.iq_websocket_connect,
    module.default_iq_websocket,
    module.iq_websocket_disconnect
  ]
}

resource "aws_apigatewayv2_stage" "iq_websocket" {
  api_id        = aws_apigatewayv2_api.iq_websocket.id
  name          = var.env
  deployment_id = aws_apigatewayv2_deployment.aws_apigatewayv2_deployment.id
}

resource "aws_apigatewayv2_api_mapping" "iq_websocket" {
  api_id      = aws_apigatewayv2_api.iq_websocket.id
  stage       = aws_apigatewayv2_stage.iq_websocket.id
  domain_name = aws_api_gateway_domain_name.iq_websocket.id
}
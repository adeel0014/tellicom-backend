module "sync_user_v2" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-auth-apis-images"
  image_tag         = "syncuserv2-${var.release_version}"
  function_name     = "authorization-syncuserv2"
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


module "agent_login" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-auth-apis-images"
  image_tag         = "agentlogin-${var.release_version}"
  function_name     = "authorization-agentlogin"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    JWT_SECRET_KEY = var.jwt_secret_key
    cacheURL       = var.elasticache_endpoint
  }
}

module "agent_login_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.agent_login.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.login_auth_resource.id
  lambda_function_name       = module.agent_login.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true


}


module "agent_auth" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-auth-apis-images"
  image_tag         = "auth-${var.release_version}"
  function_name     = "authorization-auth"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    JWT_SECRET_KEY = var.jwt_secret_key
    cacheURL       = var.elasticache_endpoint
  }
}

resource "aws_lambda_permission" "auth_lambda_permission" {
  statement_id  = "AllowExecutionFromAPIGateway"
  action        = "lambda:InvokeFunction"
  function_name = module.agent_auth.lambda_function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "arn:aws:execute-api:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:${aws_api_gateway_authorizer.agent-auth-api.rest_api_id}/authorizers/${aws_api_gateway_authorizer.agent-auth-api.id}"
  depends_on    = [aws_api_gateway_authorizer.agent-auth-api]
}

resource "aws_api_gateway_deployment" "agent_auth_apis" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  description = "Deployment for auth API"
  lifecycle {
    create_before_destroy = true
  }
}


resource "aws_api_gateway_stage" "auth-apis" {
  rest_api_id   = aws_api_gateway_rest_api.agent_auth_apis.id
  stage_name    = var.env
  deployment_id = aws_api_gateway_deployment.agent_auth_apis.id
  depends_on    = [aws_api_gateway_deployment.agent_auth_apis]
}

resource "aws_api_gateway_domain_name" "auth-apis" {
  domain_name     = var.custom_agent_api_url
  certificate_arn = var.rest_api_acm_arn
  security_policy = "TLS_1_2"

  endpoint_configuration {
    types = ["EDGE"]
  }
}

resource "aws_api_gateway_base_path_mapping" "auth-apis" {
  api_id      = aws_api_gateway_rest_api.agent_auth_apis.id
  stage_name  = aws_api_gateway_stage.auth-apis.stage_name
  domain_name = aws_api_gateway_domain_name.auth-apis.domain_name
}

resource "aws_api_gateway_authorizer" "agent-auth-api" {
  name                             = "agent-authorizer"
  rest_api_id                      = aws_api_gateway_rest_api.agent_auth_apis.id
  authorizer_uri                   = module.agent_auth.lambda_function_invoke_arn
  identity_source                  = "method.request.header.bearer"
  type                             = "TOKEN"
  authorizer_result_ttl_in_seconds = 0
}
output "email_notification_funtion_name" {
  value = module.email_notification.lambda_function_name
}
output "agent_websocket_api_endpoint" {
  value = aws_apigatewayv2_api.agent_websocket.api_endpoint
}

output "api_gateweway_invoke_url" {
  value = aws_api_gateway_stage.auth-apis.invoke_url
}

output "api_gatewewayv2_invoke_url" {
  value = aws_apigatewayv2_stage.agent_websocket.invoke_url
}

output "custom_agent_api_url" {
  value = aws_api_gateway_domain_name.auth-apis.domain_name
}

output "custom_agent_ws_api_url" {
  value = aws_api_gateway_domain_name.agent_websocket.domain_name
}

output "api_gateway_rest_api_id" {
  value = aws_api_gateway_rest_api.agent_auth_apis.id
}

output "api_gateway_root_resource_id" {
  value = aws_api_gateway_rest_api.agent_auth_apis.root_resource_id
}

output "api_gateway_authorizer_id" {
  value = aws_api_gateway_authorizer.agent-auth-api.id
}

output "api_gateway_execution_arn" {
  value = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
}
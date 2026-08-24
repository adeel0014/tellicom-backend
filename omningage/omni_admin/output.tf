output "api_gateweway_invoke_url" {
  value = aws_api_gateway_stage.admin_apis.invoke_url
}

output "custom_admin_api_url" {
  value = aws_api_gateway_domain_name.admin_apis.domain_name
}


output "api_gateway_rest_api_id" {
  value = aws_api_gateway_rest_api.admin_apis.id
}

output "api_gateway_root_resource_id" {
  value = aws_api_gateway_rest_api.admin_apis.root_resource_id
}

output "api_gateway_authorizer_id" {
  value = aws_api_gateway_authorizer.admin-api.id
}

output "api_gateway_execution_arn" {
  value = aws_api_gateway_rest_api.admin_apis.execution_arn
}
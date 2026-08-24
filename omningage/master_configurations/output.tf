output "api_gateweway_invoke_url" {
  value = aws_api_gateway_stage.master_configuration_apis.invoke_url
}

output "custom_master_config_api_url" {
  value = aws_api_gateway_domain_name.master_configuration_apis.domain_name
}
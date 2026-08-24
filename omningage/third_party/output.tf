output "api_gateweway_invoke_url" {
  value = aws_api_gateway_stage.third_party_apis.invoke_url
}

output "custom_thirparty_api_url" {
  value = aws_api_gateway_domain_name.third_party_apis.domain_name
}
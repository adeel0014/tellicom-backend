output "iq_websocket_api_endpoint" {
  value = aws_apigatewayv2_api.iq_websocket.api_endpoint
}

output "iq_websocket_invoke_url" {
  value = aws_apigatewayv2_stage.iq_websocket.invoke_url
}

output "iq_websocket_custom_api_endpoint" {
  value = aws_api_gateway_domain_name.iq_websocket.domain_name
}
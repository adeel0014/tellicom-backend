resource "aws_apigatewayv2_integration" "agent_websocket" {
  api_id           = var.websocket_id
  integration_type = "AWS_PROXY"

  integration_method = "POST"
  integration_uri    = var.lambda_function_arn
}

resource "aws_apigatewayv2_integration_response" "agent_websocket" {
  api_id                   = var.websocket_id
  integration_id           = aws_apigatewayv2_integration.agent_websocket.id
  integration_response_key = "/200/"
}

resource "aws_apigatewayv2_route" "agent_websocket" {
  api_id    = var.websocket_id
  route_key = var.route_key
  target    = "integrations/${aws_apigatewayv2_integration.agent_websocket.id}"
}

resource "aws_apigatewayv2_route_response" "agent_websocket" {
  count              = var.create_route_response ? 1 : 0
  api_id             = var.websocket_id
  route_id           = aws_apigatewayv2_route.agent_websocket.id
  route_response_key = "$default"
}

resource "aws_lambda_permission" "agent_websocket" {
  statement_id  = "AllowExecutionFromAPIGateway"
  action        = "lambda:InvokeFunction"
  function_name = var.function_name //module.websocket_connect.lambda_function_name
  principal     = "apigateway.amazonaws.com"
  # source_arn    = "${var.websocket_execution_arn}/*/*"
}
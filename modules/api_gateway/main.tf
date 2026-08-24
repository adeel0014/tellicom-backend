resource "aws_api_gateway_method" "api_gateway_method" {
  rest_api_id   = var.rest_api_id
  resource_id   = var.resource_id
  http_method   = var.http_method #"POST"
  authorization = var.authorization_type
  authorizer_id = var.authorizer_id
}

resource "aws_api_gateway_integration" "api_gateway_integration" {
  rest_api_id             = var.rest_api_id
  resource_id             = var.resource_id
  http_method             = aws_api_gateway_method.api_gateway_method.http_method
  integration_http_method = "POST"
  credentials             = var.credentials == true ? var.api_gateway_role_arn : null
  type                    = var.api_gateway_integration_type #"AWS_PROXY"
  uri                     = var.lambda_function_invoke_arn   #aws_lambda_function.agentCheckPin.invoke_arn
  passthrough_behavior    = "WHEN_NO_TEMPLATES"
  request_parameters      = var.add_request_parameters == true ? var.request_parameters : {}

  # SQS request template: FIFO queues require MessageGroupId and MessageDeduplicationId,
  # while standard queues must NOT include these parameters or SQS will return InvalidParameterValue.
  # Set is_fifo_queue = false in the module call when integrating with a standard SQS queue.
  request_templates = {
    "application/json" = var.credentials == true ? (
      var.is_fifo_queue ? "Action=SendMessage&Version=2012-11-05&MessageBody=$util.urlEncode($input.body)&MessageGroupId=$input.path('$.chatId')&MessageDeduplicationId=$context.requestId" : "Action=SendMessage&Version=2012-11-05&MessageBody=$util.urlEncode($input.body)"
      ) : (
      var.http_method == "GET" ? (
        "{ #foreach($param in $input.params().querystring.keySet()) \"$param\": \"$util.escapeJavaScript($input.params().querystring.get($param))\", #end \"headers\": { #foreach($param in $input.params().header.keySet()) \"$param\": \"$util.escapeJavaScript($input.params().header.get($param))\" #if($foreach.hasNext),#end #end } }"
        ) : (
        "{ \"body\": $input.json(\"$\"), \"headers\": { #foreach($param in $input.params().header.keySet()) \"$param\": \"$util.escapeJavaScript($input.params().header.get($param))\" #if($foreach.hasNext),#end #end } }"
      )
    )
  }
  depends_on = [aws_api_gateway_method.api_gateway_method]
}

resource "aws_api_gateway_method_response" "api_gateway_method_response" {
  rest_api_id = var.rest_api_id
  resource_id = var.resource_id
  http_method = aws_api_gateway_method.api_gateway_method.http_method
  status_code = 200
  response_parameters = {
    "method.response.header.Access-Control-Allow-Origin" = true
  }
}

resource "aws_api_gateway_integration_response" "api_gateway_integration_response" {
  rest_api_id = var.rest_api_id
  resource_id = var.resource_id
  http_method = aws_api_gateway_method.api_gateway_method.http_method
  status_code = aws_api_gateway_method_response.api_gateway_method_response.status_code
  response_parameters = {
    "method.response.header.Access-Control-Allow-Origin" = "'*'"
  }
  depends_on = [
    aws_api_gateway_integration.api_gateway_integration,
    aws_api_gateway_method_response.api_gateway_method_response
  ]
}

resource "aws_api_gateway_method" "cors_method" {
  count         = var.create_options_method == true ? 1 : 0
  rest_api_id   = var.rest_api_id
  resource_id   = var.resource_id
  http_method   = "OPTIONS"
  authorization = "NONE"
}

# CORS Integration
resource "aws_api_gateway_integration" "cors_integration" {
  count            = var.create_options_method == true ? 1 : 0
  rest_api_id      = var.rest_api_id
  resource_id      = var.resource_id
  http_method      = aws_api_gateway_method.cors_method[0].http_method
  type             = "MOCK"
  content_handling = "CONVERT_TO_TEXT"
  request_templates = {
    "application/json" = "{ \"statusCode\": 200 }"
  }
  depends_on = [aws_api_gateway_method.cors_method]
}

# CORS Method Response
resource "aws_api_gateway_method_response" "cors_methodresponse" {
  count       = var.create_options_method == true ? 1 : 0
  rest_api_id = var.rest_api_id
  resource_id = var.resource_id
  http_method = aws_api_gateway_method.cors_method[0].http_method
  status_code = "200"
  response_models = {
    "application/json" = "Empty"
  }
  response_parameters = {
    "method.response.header.Access-Control-Allow-Headers" = true,
    "method.response.header.Access-Control-Allow-Methods" = true,
    "method.response.header.Access-Control-Allow-Origin"  = true
  }
  depends_on = [aws_api_gateway_method.cors_method]
}

# CORS Integration Response
resource "aws_api_gateway_integration_response" "cors_integrationresponse" {
  count       = var.create_options_method == true ? 1 : 0
  rest_api_id = var.rest_api_id
  resource_id = var.resource_id
  http_method = aws_api_gateway_method.cors_method[0].http_method
  status_code = aws_api_gateway_method_response.cors_methodresponse[0].status_code
  response_parameters = {
    "method.response.header.Access-Control-Allow-Headers" = "'Content-Type,X-Amz-Date,Authorization,X-Api-Key,X-Amz-Security-Token,userid,env,instance,instanceid,bearer,skip,source'",
    "method.response.header.Access-Control-Allow-Methods" = "'GET,OPTIONS,POST,DELETE,PATCH,PUT'",
    "method.response.header.Access-Control-Allow-Origin"  = "'*'"
  }
  response_templates = {
    "application/json" = <<EOF
EOF
  }
  depends_on = [
    aws_api_gateway_method_response.cors_methodresponse,
    aws_api_gateway_integration.cors_integration,
  ]
}


resource "aws_lambda_permission" "lambda_permission_apigateway" {
  count = var.lambda_function_name != "" ? 1 : 0

  action        = "lambda:InvokeFunction"
  function_name = var.lambda_function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${var.execution_arn}/*/*"
}
# resource "aws_api_gateway_method" "api_gateway_method" {
#   rest_api_id   = var.rest_api_id
#   resource_id   = var.resource_id
#   http_method   = var.http_method #"POST"
#   authorization = var.authorization_type
#   authorizer_id = var.authorizer_id
# }

# resource "aws_api_gateway_integration" "api_gateway_integration" {
#   rest_api_id             = var.rest_api_id
#   resource_id             = var.resource_id
#   http_method             = aws_api_gateway_method.api_gateway_method.http_method
#   integration_http_method = "POST"
#   type                    = var.api_gateway_integration_type #"AWS_PROXY"
#   uri                     = var.lambda_function_invoke_arn   #aws_lambda_function.agentCheckPin.invoke_arn
#   passthrough_behavior    = "WHEN_NO_TEMPLATES"
#   request_parameters = var.add_request_parameters ? {
#     "integration.request.header.X-Amz-Invocation-Type" = "'Event'"
#   } : {}

#   request_templates = {
#     "application/json" = var.http_method == "GET" ? (
#       "{ #foreach($param in $input.params().querystring.keySet()) \"$param\": \"$util.escapeJavaScript($input.params().querystring.get($param))\", #end \"headers\": { #foreach($param in $input.params().header.keySet()) \"$param\": \"$util.escapeJavaScript($input.params().header.get($param))\" #if($foreach.hasNext),#end #end } }"
#       ) : (
#       "{ \"body\": $input.json(\"$\"), \"headers\": { #foreach($param in $input.params().header.keySet()) \"$param\": \"$util.escapeJavaScript($input.params().header.get($param))\" #if($foreach.hasNext),#end #end } }"
#     )
#   }
#   depends_on = [aws_api_gateway_method.api_gateway_method]
# }

# resource "aws_api_gateway_method_response" "api_gateway_method_response" {
#   rest_api_id = var.rest_api_id
#   resource_id = var.resource_id
#   http_method = aws_api_gateway_method.api_gateway_method.http_method
#   status_code = 200
#   response_parameters = {
#     "method.response.header.Access-Control-Allow-Origin" = true
#   }
# }

# resource "aws_api_gateway_integration_response" "api_gateway_integration_response" {
#   rest_api_id = var.rest_api_id
#   resource_id = var.resource_id
#   http_method = aws_api_gateway_method.api_gateway_method.http_method
#   status_code = aws_api_gateway_method_response.api_gateway_method_response.status_code
#   response_parameters = {
#     "method.response.header.Access-Control-Allow-Origin" = "'*'"
#   }
#   depends_on = [
#     aws_api_gateway_integration.api_gateway_integration,
#     aws_api_gateway_method_response.api_gateway_method_response
#   ]
# }

# resource "aws_api_gateway_method" "cors_method" {
#   count         = var.create_options_method == true ? 1 : 0
#   rest_api_id   = var.rest_api_id
#   resource_id   = var.resource_id
#   http_method   = "OPTIONS"
#   authorization = "NONE"
# }

# # CORS Integration
# resource "aws_api_gateway_integration" "cors_integration" {
#   count            = var.create_options_method == true ? 1 : 0
#   rest_api_id      = var.rest_api_id
#   resource_id      = var.resource_id
#   http_method      = aws_api_gateway_method.cors_method[0].http_method
#   type             = "MOCK"
#   content_handling = "CONVERT_TO_TEXT"
#   request_templates = {
#     "application/json" = "{ \"statusCode\": 200 }"
#   }
#   depends_on = [aws_api_gateway_method.cors_method]
# }

# # CORS Method Response
# resource "aws_api_gateway_method_response" "cors_methodresponse" {
#   count       = var.create_options_method == true ? 1 : 0
#   rest_api_id = var.rest_api_id
#   resource_id = var.resource_id
#   http_method = aws_api_gateway_method.cors_method[0].http_method
#   status_code = "200"
#   response_models = {
#     "application/json" = "Empty"
#   }
#   response_parameters = {
#     "method.response.header.Access-Control-Allow-Headers" = true,
#     "method.response.header.Access-Control-Allow-Methods" = true,
#     "method.response.header.Access-Control-Allow-Origin"  = true
#   }
#   depends_on = [aws_api_gateway_method.cors_method]
# }

# # CORS Integration Response
# resource "aws_api_gateway_integration_response" "cors_integrationresponse" {
#   count       = var.create_options_method == true ? 1 : 0
#   rest_api_id = var.rest_api_id
#   resource_id = var.resource_id
#   http_method = aws_api_gateway_method.cors_method[0].http_method
#   status_code = aws_api_gateway_method_response.cors_methodresponse[0].status_code
#   response_parameters = {
#     "method.response.header.Access-Control-Allow-Headers" = "'Content-Type,X-Amz-Date,Authorization,X-Api-Key,X-Amz-Security-Token,userid,env,instance,instanceid,bearer,skip,source'",
#     "method.response.header.Access-Control-Allow-Methods" = "'GET,OPTIONS,POST,DELETE,PATCH,PUT'",
#     "method.response.header.Access-Control-Allow-Origin"  = "'*'"
#   }
#   response_templates = {
#     "application/json" = <<EOF
# EOF
#   }
#   depends_on = [
#     aws_api_gateway_method_response.cors_methodresponse,
#     aws_api_gateway_integration.cors_integration,
#   ]
# }


# resource "aws_lambda_permission" "lambda_permission_apigateway" {
#   action        = "lambda:InvokeFunction"
#   function_name = var.lambda_function_name
#   principal     = "apigateway.amazonaws.com"
#   source_arn    = "${var.execution_arn}/*/*"
# }
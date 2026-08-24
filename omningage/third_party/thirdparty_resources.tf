resource "aws_api_gateway_rest_api" "third_party_apis" {
  name           = "${var.org}-${var.account}-${var.env}-third-party-001"
  api_key_source = "HEADER"
  endpoint_configuration {
    types = ["REGIONAL"]
  }
  put_rest_api_mode = "overwrite"
}

resource "aws_api_gateway_resource" "facebook_webhook_resource" {
  rest_api_id = aws_api_gateway_rest_api.third_party_apis.id
  parent_id   = aws_api_gateway_rest_api.third_party_apis.root_resource_id
  path_part   = "facebookwebhook"
}

resource "aws_api_gateway_resource" "email_stats_resource" {
  rest_api_id = aws_api_gateway_rest_api.third_party_apis.id
  parent_id   = aws_api_gateway_rest_api.third_party_apis.root_resource_id
  path_part   = "emailstats"
}

resource "aws_api_gateway_resource" "email_thread_parent_resource" {
  rest_api_id = aws_api_gateway_rest_api.third_party_apis.id
  parent_id   = aws_api_gateway_rest_api.third_party_apis.root_resource_id
  path_part   = "email"
}

resource "aws_api_gateway_resource" "update_email_thread_status_resource" {
  rest_api_id = aws_api_gateway_rest_api.third_party_apis.id
  parent_id   = aws_api_gateway_resource.email_thread_parent_resource.id
  path_part   = "threadstatus"
}

resource "aws_api_gateway_resource" "get_email_conversation_resource" {
  rest_api_id = aws_api_gateway_rest_api.third_party_apis.id
  parent_id   = aws_api_gateway_rest_api.third_party_apis.root_resource_id
  path_part   = "conversation"
}


# resource "aws_api_gateway_resource" "weekly_avg_email_stats_resource" {
#   rest_api_id = aws_api_gateway_rest_api.third_party_apis.id
#   parent_id   = aws_api_gateway_rest_api.third_party_apis.root_resource_id
#   path_part   = "avgemailstats"
# }

resource "aws_api_gateway_resource" "facebook_resource" {
  rest_api_id = aws_api_gateway_rest_api.third_party_apis.id
  parent_id   = aws_api_gateway_rest_api.third_party_apis.root_resource_id
  path_part   = "facebook"
}

resource "aws_api_gateway_resource" "facebook_sendmessage_resource" {
  rest_api_id = aws_api_gateway_rest_api.third_party_apis.id
  parent_id   = aws_api_gateway_rest_api.third_party_apis.root_resource_id
  path_part   = "sendmessage"
}

resource "aws_api_gateway_resource" "sequenceshift_resource" {
  rest_api_id = aws_api_gateway_rest_api.third_party_apis.id
  parent_id   = aws_api_gateway_rest_api.third_party_apis.root_resource_id
  path_part   = "sequenceshift"
}

resource "aws_api_gateway_resource" "whatsappsendmessage_resource" {
  rest_api_id = aws_api_gateway_rest_api.third_party_apis.id
  parent_id   = aws_api_gateway_rest_api.third_party_apis.root_resource_id
  path_part   = "whatsappsendmessage"
}

resource "aws_api_gateway_resource" "whatsappwebhook_resource" {
  rest_api_id = aws_api_gateway_rest_api.third_party_apis.id
  parent_id   = aws_api_gateway_rest_api.third_party_apis.root_resource_id
  path_part   = "whatsappwebhook"
}
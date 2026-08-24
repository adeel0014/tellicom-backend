resource "aws_api_gateway_resource" "omnichat_resource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_rest_api.agent_auth_apis.root_resource_id
  path_part   = "omnichat"
}

resource "aws_api_gateway_resource" "omnichat_message_resource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.omnichat_resource.id
  path_part   = "message"
}

resource "aws_api_gateway_resource" "omnichat_messagestatus_resource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.omnichat_message_resource.id
  path_part   = "status"
}

resource "aws_api_gateway_resource" "get_chat_interactions_resource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.omnichat_resource.id
  path_part   = "interactions"
}

resource "aws_api_gateway_resource" "omnichat_group_resource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.omnichat_resource.id
  path_part   = "group"
}

resource "aws_api_gateway_resource" "omnichat_group_chatid_resource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.omnichat_group_resource.id
  path_part   = "{chatId}"
}

resource "aws_api_gateway_resource" "omnichat_group_participants_resource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.omnichat_group_chatid_resource.id
  path_part   = "participants"
}
resource "aws_api_gateway_rest_api" "master_configuration_apis" {
  name           = "${var.org}-${var.account}-${var.env}-master_configuration-001"
  api_key_source = "HEADER"
  endpoint_configuration {
    types = ["REGIONAL"]
  }
  put_rest_api_mode = "overwrite"
}

resource "aws_api_gateway_resource" "omningage_resource" {
  rest_api_id = aws_api_gateway_rest_api.master_configuration_apis.id
  parent_id   = aws_api_gateway_rest_api.master_configuration_apis.root_resource_id
  path_part   = "omningage"
}

resource "aws_api_gateway_resource" "omningage_details_subresource" {
  rest_api_id = aws_api_gateway_rest_api.master_configuration_apis.id
  parent_id   = aws_api_gateway_resource.omningage_resource.id
  path_part   = "details"
}

resource "aws_api_gateway_resource" "omningage_customerid_subresource" {
  rest_api_id = aws_api_gateway_rest_api.master_configuration_apis.id
  parent_id   = aws_api_gateway_resource.omningage_resource.id
  path_part   = "{customerid}"
}

resource "aws_api_gateway_resource" "omningage_customerid_configuration_subresource" {
  rest_api_id = aws_api_gateway_rest_api.master_configuration_apis.id
  parent_id   = aws_api_gateway_resource.omningage_customerid_subresource.id
  path_part   = "configuration"
}

resource "aws_api_gateway_resource" "llm_configuration_subresource" {
  rest_api_id = aws_api_gateway_rest_api.master_configuration_apis.id
  parent_id   = aws_api_gateway_resource.omningage_customerid_subresource.id
  path_part   = "llmconfig"
}

resource "aws_api_gateway_resource" "ai_suggestion_list_subresource" {
  rest_api_id = aws_api_gateway_rest_api.master_configuration_apis.id
  parent_id   = aws_api_gateway_resource.omningage_resource.id
  path_part   = "aisuggestionlist"
}
resource "aws_api_gateway_resource" "get_user_feedback_subresource" {
  rest_api_id = aws_api_gateway_rest_api.master_configuration_apis.id
  parent_id   = aws_api_gateway_resource.omningage_resource.id
  path_part   = "userfeedback"
}
resource "aws_api_gateway_resource" "download_user_feedback_report_subresource" {
  rest_api_id = aws_api_gateway_rest_api.master_configuration_apis.id
  parent_id   = aws_api_gateway_resource.get_user_feedback_subresource.id
  path_part   = "download"
}



resource "aws_api_gateway_resource" "omningage_customerid_report_subresource" {
  rest_api_id = aws_api_gateway_rest_api.master_configuration_apis.id
  parent_id   = aws_api_gateway_resource.omningage_customerid_subresource.id
  path_part   = "report"
}

resource "aws_api_gateway_resource" "omningage_customerid_report_loginlogout_subresource" {
  rest_api_id = aws_api_gateway_rest_api.master_configuration_apis.id
  parent_id   = aws_api_gateway_resource.omningage_customerid_report_subresource.id
  path_part   = "loginlogout"
}

resource "aws_api_gateway_resource" "omningage_customerid_users_subresource" {
  rest_api_id = aws_api_gateway_rest_api.master_configuration_apis.id
  parent_id   = aws_api_gateway_resource.omningage_customerid_subresource.id
  path_part   = "users"
}

resource "aws_api_gateway_resource" "release_subresource" {
  rest_api_id = aws_api_gateway_rest_api.master_configuration_apis.id
  parent_id   = aws_api_gateway_resource.omningage_resource.id
  path_part   = "release"
}

resource "aws_api_gateway_resource" "update_release_subresource" {
  rest_api_id = aws_api_gateway_rest_api.master_configuration_apis.id
  parent_id   = aws_api_gateway_resource.omningage_resource.id
  path_part   = "update_release"
}

resource "aws_api_gateway_resource" "get_release_subresource" {
  rest_api_id = aws_api_gateway_rest_api.master_configuration_apis.id
  parent_id   = aws_api_gateway_resource.omningage_resource.id
  path_part   = "get_release"
}


resource "aws_api_gateway_resource" "release_items_subresource" {
  rest_api_id = aws_api_gateway_rest_api.master_configuration_apis.id
  parent_id   = aws_api_gateway_resource.omningage_resource.id
  path_part   = "releaseitems"
}


resource "aws_api_gateway_resource" "get_agent_names_subresource" {
  rest_api_id = aws_api_gateway_rest_api.master_configuration_apis.id
  parent_id   = aws_api_gateway_resource.omningage_resource.id
  path_part   = "agentnames"
}

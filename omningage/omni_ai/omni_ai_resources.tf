resource "aws_api_gateway_resource" "ai_suggestion" {
  rest_api_id = var.agent_rest_api_id
  parent_id   = var.agent_api_gateway_root_resource_id //aws_api_gateway_rest_api.agent_auth_apis.root_resource_id 
  path_part   = "ai"
}
resource "aws_api_gateway_resource" "ai_suggestion_subresource" {
  rest_api_id = var.agent_rest_api_id
  parent_id   = aws_api_gateway_resource.ai_suggestion.id
  path_part   = "suggestions"
}
resource "aws_api_gateway_resource" "generate_subresource" {
  rest_api_id = var.agent_rest_api_id
  parent_id   = aws_api_gateway_resource.ai_suggestion_subresource.id
  path_part   = "generate"
}

resource "aws_api_gateway_resource" "context_summary_subresource" {
  rest_api_id = var.agent_rest_api_id
  parent_id   = aws_api_gateway_resource.ai_suggestion.id
  path_part   = "context-summary"
}

resource "aws_api_gateway_resource" "clear_context_cache_subresource" {
  rest_api_id = var.agent_rest_api_id
  parent_id   = aws_api_gateway_resource.ai_suggestion.id
  path_part   = "clear-context"
}

resource "aws_api_gateway_resource" "save_ai_context_feedback_subresource" {
  rest_api_id = var.agent_rest_api_id
  parent_id   = aws_api_gateway_resource.context_summary_subresource.id
  path_part   = "save"
}

resource "aws_api_gateway_resource" "get_ai_context_feedback_metrics_subresource" {
  rest_api_id = var.agent_rest_api_id
  parent_id   = aws_api_gateway_resource.context_summary_subresource.id
  path_part   = "metrics"
}

resource "aws_api_gateway_resource" "save_ai_suggestion_subresource" {
  rest_api_id = var.agent_rest_api_id
  parent_id   = aws_api_gateway_resource.ai_suggestion_subresource.id
  path_part   = "save"
}

resource "aws_api_gateway_resource" "ai_suggestions_stats_subresource" {
  rest_api_id = var.agent_rest_api_id
  parent_id   = aws_api_gateway_resource.ai_suggestion_subresource.id
  path_part   = "stats"
}

resource "aws_api_gateway_resource" "weekly_suggestions_subresource" {
  rest_api_id = var.agent_rest_api_id
  parent_id   = aws_api_gateway_resource.ai_suggestion_subresource.id
  path_part   = "weekly-stats"
}

resource "aws_api_gateway_resource" "ai_resource" {
  rest_api_id = var.admin_rest_api_id
  parent_id   = var.admin_api_gateway_root_resource_id
  path_part   = "ai"
}

resource "aws_api_gateway_resource" "knowledgebase_resource" {
  rest_api_id = var.admin_rest_api_id
  parent_id   = aws_api_gateway_resource.ai_resource.id
  path_part   = "knowledge_base"
}
resource "aws_api_gateway_resource" "delete_Knowledge_resource" {
  rest_api_id = var.admin_rest_api_id
  parent_id   = aws_api_gateway_resource.knowledgebase_resource.id
  path_part   = "deletefile"
}
resource "aws_api_gateway_resource" "upload_Knowledge_resource" {
  rest_api_id = var.admin_rest_api_id
  parent_id   = aws_api_gateway_resource.knowledgebase_resource.id
  path_part   = "uploadfile"
}

resource "aws_api_gateway_resource" "get_Knowledge_resource" {
  rest_api_id = var.admin_rest_api_id
  parent_id   = aws_api_gateway_resource.knowledgebase_resource.id
  path_part   = "getfile"
}

resource "aws_api_gateway_resource" "llm_config_subresource" {
  rest_api_id = var.admin_rest_api_id
  parent_id   = aws_api_gateway_resource.knowledgebase_resource.id
  path_part   = "config"
}

resource "aws_api_gateway_resource" "llm_token_counts_subresource" {
  rest_api_id = var.admin_rest_api_id
  parent_id   = aws_api_gateway_resource.knowledgebase_resource.id
  path_part   = "tokencounts"
}
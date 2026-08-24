data "aws_caller_identity" "current" {}
data "aws_region" "current" {}

module "ai_suggestion" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-ai-apis-images"
  image_tag         = "aisuggestions-${var.release_version}"
  function_name     = "ai_Suggestions"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  lambda_timeout    = 20
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    knowledgeBaseS3BucketName = "${var.org}-${var.account}-${var.env}-ai-suggestions-002"
    tokenConsumptionSQSURL    = var.process_token_consumption_sqs_url
    cacheURL                  = var.elasticache_endpoint
  }
}
module "ai_suggestion_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = var.agent_rest_api_id
  http_method                = "POST"
  lambda_function_invoke_arn = module.ai_suggestion.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.generate_subresource.id
  lambda_function_name       = module.ai_suggestion.lambda_function_name
  execution_arn              = var.agent_api_gateway_execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = var.agent_api_gateway_authorizer
}

module "ai_context_summary" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-ai-apis-images"
  image_tag         = "aicontextsummary-${var.release_version}"
  function_name     = "ai_context_summary"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  lambda_timeout    = 30
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    appSyncUrl             = var.appsync_url
    region                 = "${data.aws_region.current.name}"
    cacheURL               = var.elasticache_endpoint
    knowledgeBaseS3BucketName = "${var.org}-${var.account}-${var.env}-ai-suggestions-002"
    tokenConsumptionSQSURL = var.process_token_consumption_sqs_url
  }
}

resource "aws_lambda_event_source_mapping" "ai_context_summary_sqs" {
  event_source_arn = "arn:aws:sqs:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:${var.ai_context_summary_sqs_name}"
  enabled          = true
  function_name    = module.ai_context_summary.lambda_function_arn
  batch_size       = 10
  depends_on       = [module.ai_context_summary]
}

module "ai_context_summary_api_gateway" {
  source = "../../modules/api_gateway"

  rest_api_id                  = var.agent_rest_api_id
  http_method                  = "POST"
  lambda_function_invoke_arn   = "arn:aws:apigateway:${data.aws_region.current.name}:sqs:path//${data.aws_caller_identity.current.account_id}/${var.ai_context_summary_sqs_name}"
  resource_id                  = aws_api_gateway_resource.context_summary_subresource.id
  lambda_function_name         = ""
  execution_arn                = var.agent_api_gateway_execution_arn
  credentials                  = true
  api_gateway_integration_type = "AWS"
  add_request_parameters       = true
  request_parameters = {
    "integration.request.header.Content-Type" = "'application/x-www-form-urlencoded'"
  }
  api_gateway_role_arn  = var.api_gateway_sqs_role_arn
  is_fifo_queue         = false # Standard SQS queue — FIFO params (MessageGroupId, MessageDeduplicationId) must be excluded
  create_options_method = true
}

module "clear_gemini_context_cache" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-ai-apis-images"
  image_tag         = "cleargeminicontextcache-${var.release_version}"
  function_name     = "ai_cleargeminicontext"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  lambda_timeout    = 10
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    cacheURL        = var.elasticache_endpoint
  }
}

module "clear_gemini_context_cache_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = var.agent_rest_api_id
  http_method                = "GET"
  lambda_function_invoke_arn = module.clear_gemini_context_cache.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.clear_context_cache_subresource.id
  lambda_function_name       = module.clear_gemini_context_cache.lambda_function_name
  execution_arn              = var.agent_api_gateway_execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = var.agent_api_gateway_authorizer
}

module "save_ai_context_feedback" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-ai-apis-images"
  image_tag         = "saveaicontextfeedback-${var.release_version}"
  function_name     = "ai_savecontextfeedback"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}
module "save_ai_context_feedback_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = var.agent_rest_api_id
  http_method                = "POST"
  lambda_function_invoke_arn = module.save_ai_context_feedback.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.save_ai_context_feedback_subresource.id
  lambda_function_name       = module.save_ai_context_feedback.lambda_function_name
  execution_arn              = var.agent_api_gateway_execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = var.agent_api_gateway_authorizer

}

module "get_ai_context_feedback_metrics" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-ai-apis-images"
  image_tag         = "getaicontextfeedbackmetrics-${var.release_version}"
  function_name     = "ai-context_feedback_metrics"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}
module "get_ai_context_feedback_metrics_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = var.agent_rest_api_id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_ai_context_feedback_metrics.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.get_ai_context_feedback_metrics_subresource.id
  lambda_function_name       = module.get_ai_context_feedback_metrics.lambda_function_name
  execution_arn              = var.agent_api_gateway_execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = var.agent_api_gateway_authorizer

}

module "delete_Knowledge_Base" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-ai-apis-images"
  image_tag         = "deleteknowledgebasefile-${var.release_version}"
  function_name     = "deleteknowledgebase"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    knowledgeBaseS3BucketName = "${var.org}-${var.account}-${var.env}-ai-suggestions-002"
    deleteFromGeminiStore     = var.delete_file_from_gemini_file_store_sqs_url
    queueUrl = "https://sqs.${data.aws_region.current.name}.amazonaws.com/${data.aws_caller_identity.current.account_id}/${var.admin_audit_logs_sqs_name}"
  }
}

module "delete_Knowledge_Base_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = var.admin_rest_api_id
  http_method                = "DELETE"
  lambda_function_invoke_arn = module.delete_Knowledge_Base.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.delete_Knowledge_resource.id
  lambda_function_name       = module.delete_Knowledge_Base.lambda_function_name
  execution_arn              = var.admin_api_gateway_execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = var.admin_api_gateway_authorizer
}

module "get_knowledge_Base" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-ai-apis-images"
  image_tag         = "getknowledgebasefile-${var.release_version}"
  function_name     = "getknowledgebasefile"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    giminiLLMmodelSecretKey   = ""
    knowledgeBaseS3BucketName = "${var.org}-${var.account}-${var.env}-ai-suggestions-002"
  }
}

module "get_knowledge_Base_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = var.admin_rest_api_id
  http_method                = "POST"
  lambda_function_invoke_arn = module.get_knowledge_Base.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.get_Knowledge_resource.id
  lambda_function_name       = module.get_knowledge_Base.lambda_function_name
  execution_arn              = var.admin_api_gateway_execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = var.admin_api_gateway_authorizer
}

module "upload_knowledge_base" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-ai-apis-images"
  image_tag         = "uploadknowledgebasefile-${var.release_version}"
  function_name     = "uploadknowledgebasefile"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    giminiLLMmodelSecretKey   = ""
    knowledgeBaseS3BucketName = "${var.org}-${var.account}-${var.env}-ai-suggestions-002"
    cacheURL                  = var.elasticache_endpoint
    queueUrl = "https://sqs.${data.aws_region.current.name}.amazonaws.com/${data.aws_caller_identity.current.account_id}/${var.admin_audit_logs_sqs_name}"
  }
}

module "upload_knowledge_base_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = var.admin_rest_api_id
  http_method                = "POST"
  lambda_function_invoke_arn = module.upload_knowledge_base.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.upload_Knowledge_resource.id
  lambda_function_name       = module.upload_knowledge_base.lambda_function_name
  execution_arn              = var.admin_api_gateway_execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = var.admin_api_gateway_authorizer
}

module "save_ai_suggestion" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-ai-apis-images"
  image_tag         = "saveaisuggestion-${var.release_version}"
  function_name     = "save_ai_Suggestion"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}
module "save_ai_suggestion_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = var.agent_rest_api_id
  http_method                = "POST"
  lambda_function_invoke_arn = module.save_ai_suggestion.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.save_ai_suggestion_subresource.id
  lambda_function_name       = module.save_ai_suggestion.lambda_function_name
  execution_arn              = var.agent_api_gateway_execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = var.agent_api_gateway_authorizer

}

module "llm_token_counts" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-ai-apis-images"
  image_tag         = "llmtokencounts-${var.release_version}"
  function_name     = "admin-llmtokencounts"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "llm_token_counts_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = var.admin_rest_api_id
  http_method                = "GET"
  lambda_function_invoke_arn = module.llm_token_counts.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.llm_token_counts_subresource.id
  lambda_function_name       = module.llm_token_counts.lambda_function_name
  execution_arn              = var.admin_api_gateway_execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = var.admin_api_gateway_authorizer
}

module "ai_suggestions_stats" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-ai-apis-images"
  image_tag         = "aisuggestionsstats-${var.release_version}"
  function_name     = "agent_ai_suggestions_stats"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}
module "ai_suggestions_stats_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = var.agent_rest_api_id
  http_method                = "GET"
  lambda_function_invoke_arn = module.ai_suggestions_stats.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.ai_suggestions_stats_subresource.id
  lambda_function_name       = module.ai_suggestions_stats.lambda_function_name
  execution_arn              = var.agent_api_gateway_execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = var.agent_api_gateway_authorizer

}

module "weekly_suggestions" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-ai-apis-images"
  image_tag         = "weeklysuggestions-${var.release_version}"
  function_name     = "agent_weekly_suggestions"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}
module "weekly_suggestions_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = var.agent_rest_api_id
  http_method                = "GET"
  lambda_function_invoke_arn = module.weekly_suggestions.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.weekly_suggestions_subresource.id
  lambda_function_name       = module.weekly_suggestions.lambda_function_name
  execution_arn              = var.agent_api_gateway_execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = var.agent_api_gateway_authorizer

}

module "get_llm_config" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-ai-apis-images"
  image_tag         = "getllmconfig-${var.release_version}"
  function_name     = "admin-getllmconfig"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "get_llm_config_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = var.admin_rest_api_id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_llm_config.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.llm_config_subresource.id
  lambda_function_name       = module.get_llm_config.lambda_function_name
  execution_arn              = var.admin_api_gateway_execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = var.admin_api_gateway_authorizer
}

module "update_llm_config" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-ai-apis-images"
  image_tag         = "updatellmconfig-${var.release_version}"
  function_name     = "admin-updatellmconfig"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    cacheURL = var.elasticache_endpoint
    queueUrl = "https://sqs.${data.aws_region.current.name}.amazonaws.com/${data.aws_caller_identity.current.account_id}/${var.admin_audit_logs_sqs_name}"
  }
}

module "update_llm_config_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = var.admin_rest_api_id
  http_method                = "PUT"
  lambda_function_invoke_arn = module.update_llm_config.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.llm_config_subresource.id
  lambda_function_name       = module.update_llm_config.lambda_function_name
  execution_arn              = var.admin_api_gateway_execution_arn
  create_options_method      = false
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = var.admin_api_gateway_authorizer
}

module "kb_text_extractor" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-ai-apis-images"
  image_tag         = "kbtextextractor-${var.release_version}"
  function_name     = "admin-kbtextextractor"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 300
  env_vars = {
    knowledgeBaseS3BucketName = "${var.org}-${var.account}-${var.env}-ai-suggestions-002"
    kbGeminiSQSURL            = var.upload_file_to_gemini_file_store_sqs_url
  }
}


resource "aws_lambda_permission" "allow_s3" {
  statement_id  = "AllowExecutionFromS3"
  action        = "lambda:InvokeFunction"
  function_name = module.kb_text_extractor.lambda_function_name
  principal     = "s3.amazonaws.com"
  source_arn    = "arn:aws:s3:::${var.org}-${var.account}-${var.env}-ai-suggestions-002"
}

resource "aws_s3_bucket_notification" "bucket_notification" {
  bucket = "${var.org}-${var.account}-${var.env}-ai-suggestions-002"

  lambda_function {
    lambda_function_arn = module.kb_text_extractor.lambda_function_arn
    events              = ["s3:ObjectCreated:*"]
    filter_prefix       = "knowledge-base/"
  }

  depends_on = [
    aws_lambda_permission.allow_s3
  ]
}


module "gemini_file_store_lambda" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-ai-apis-images"
  image_tag         = "geminifilestore-${var.release_version}"
  function_name     = "admin-geminifilestore"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 60
  env_vars = {
    knowledgeBaseS3BucketName = "${var.org}-${var.account}-${var.env}-ai-suggestions-002"
    cacheURL                  = var.elasticache_endpoint
  }
}

resource "aws_lambda_event_source_mapping" "upload_file_to_gemini_file_store_sqs" {
  event_source_arn = "arn:aws:sqs:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:${var.upload_file_to_gemini_file_store_sqs_name}"
  enabled          = true
  function_name    = module.gemini_file_store_lambda.lambda_function_arn
  batch_size       = 1
  scaling_config {
    maximum_concurrency = 3
  }
  depends_on = [module.gemini_file_store_lambda]
}


module "process_token_consumption" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-ai-apis-images"
  image_tag         = "processtokenconsumption-${var.release_version}"
  function_name     = "ai-processtokenconsumption"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
}

resource "aws_lambda_event_source_mapping" "process_token_consumption_sqs" {
  event_source_arn = "arn:aws:sqs:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:${var.process_token_consumption_sqs_name}"
  enabled          = true
  function_name    = module.process_token_consumption.lambda_function_arn
  batch_size       = 1
  scaling_config {
    maximum_concurrency = 3
  }
  depends_on = [module.process_token_consumption]
}

module "consumption_token_sync_lambda" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-ai-apis-images"
  image_tag         = "synctokenconsumptions-${var.release_version}"
  function_name     = "admin-synctokenconsumptions"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 60
  env_vars = {
    knowledgeBaseS3BucketName = "${var.org}-${var.account}-${var.env}-ai-suggestions-002"
    cacheURL                  = var.elasticache_endpoint
  }
}

module "sync_token_consumption_eventBridge" {
  source = "../../modules/event_bridge"

  lambda_function_name = module.consumption_token_sync_lambda.lambda_function_name
  org                  = var.org
  account              = var.account
  env                  = var.env
  event_name           = "sync-token-consumptions-event"
  lambda_function_arn  = module.consumption_token_sync_lambda.lambda_function_arn
  schedule_expression  = "rate(60 minutes)"
}

module "delete_file_from_gemini_store_lambda" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-ai-apis-images"
  image_tag         = "deletefromgeministore-${var.release_version}"
  function_name     = "admin-deletefromgeministore"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 120
}
resource "aws_lambda_event_source_mapping" "delete_file_from_gemini_file_store_sqs" {
  event_source_arn = "arn:aws:sqs:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:${var.delete_file_from_gemini_file_store_sqs_name}"
  enabled          = true
  function_name    = module.delete_file_from_gemini_store_lambda.lambda_function_arn
  batch_size       = 1
  scaling_config {
    maximum_concurrency = 3
  }
  depends_on = [module.delete_file_from_gemini_store_lambda]
}
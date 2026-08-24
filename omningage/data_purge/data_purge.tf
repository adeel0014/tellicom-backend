data "aws_region" "current" {}
data "aws_caller_identity" "current" {}

################################################### DATA PURGE SCHEDULER ####################################################

module "purge_scheduler" {
  source = "../../modules/lambda_function"

  repository_name        = "${var.org}-${var.account}-${var.env}-data-purge-apis-images"
  image_tag              = "purgescheduler-${var.release_version}"
  function_name          = "data-purge-scheduler"
  lambda_role_arn        = var.lambda_role_arn
  maximum_retry_attempts = 0
  subnet_for_lambda      = var.subnet_for_lambda
  sg_for_lambda          = var.sg_for_lambda
  env                    = var.env
  org                    = var.org
  account                = var.account
  lambda_timeout         = 60

  env_vars = {
    cacheURL                  = var.elasticache_endpoint
    PURGE_USER_EVENTS_SQS_URL = "https://sqs.${data.aws_region.current.name}.amazonaws.com/${data.aws_caller_identity.current.account_id}/${var.purge_user_events_sqs_name}"
    PURGE_CTR_EVENTS_SQS_URL  = "https://sqs.${data.aws_region.current.name}.amazonaws.com/${data.aws_caller_identity.current.account_id}/${var.purge_ctr_events_sqs_name}"
  }
}

module "purge_scheduler_trigger" {
  source = "../../modules/event_bridge"

  env                  = var.env
  org                  = var.org
  account              = var.account
  event_name           = "purgescheduler"
  schedule_expression  = "rate(1 hour)"
  lambda_function_arn  = module.purge_scheduler.lambda_function_arn
  lambda_function_name = module.purge_scheduler.lambda_function_name
  depends_on           = [module.purge_scheduler]
}

################################################### PURGE USER EVENTS ####################################################

module "purge_user_events" {
  source = "../../modules/lambda_function"

  repository_name        = "${var.org}-${var.account}-${var.env}-data-purge-apis-images"
  image_tag              = "purgeuserevents-${var.release_version}"
  function_name          = "data-purge-userevents"
  lambda_role_arn        = var.lambda_role_arn
  maximum_retry_attempts = 2
  subnet_for_lambda      = var.subnet_for_lambda
  sg_for_lambda          = var.sg_for_lambda
  env                    = var.env
  org                    = var.org
  account                = var.account
  lambda_timeout         = 900

  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

resource "aws_lambda_event_source_mapping" "purge_user_events_sqs" {
  event_source_arn = "arn:aws:sqs:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:${var.purge_user_events_sqs_name}"
  enabled          = true
  function_name    = module.purge_user_events.lambda_function_arn
  batch_size       = 1
  depends_on       = [module.purge_user_events]
}

################################################### PURGE CTR EVENTS ####################################################

module "purge_ctr_events" {
  source = "../../modules/lambda_function"

  repository_name        = "${var.org}-${var.account}-${var.env}-data-purge-apis-images"
  image_tag              = "purgectrevents-${var.release_version}"
  function_name          = "data-purge-ctrevents"
  lambda_role_arn        = var.lambda_role_arn
  maximum_retry_attempts = 2
  subnet_for_lambda      = var.subnet_for_lambda
  sg_for_lambda          = var.sg_for_lambda
  env                    = var.env
  org                    = var.org
  account                = var.account
  lambda_timeout         = 900

  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

resource "aws_lambda_event_source_mapping" "purge_ctr_events_sqs" {
  event_source_arn = "arn:aws:sqs:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:${var.purge_ctr_events_sqs_name}"
  enabled          = true
  function_name    = module.purge_ctr_events.lambda_function_arn
  batch_size       = 1
  depends_on       = [module.purge_ctr_events]
}

################################################### GET CUSTOMER DETAILS ####################################################
module "get_customer_details" {
  source = "../../modules/lambda_function"

  repository_name        = "${var.org}-${var.account}-${var.env}-master-configurations-apis-images"
  image_tag              = "getcustomerdetails-${var.release_version}"
  function_name          = "master-config-getcustomerdetails"
  lambda_role_arn        = var.lambda_role_arn
  maximum_retry_attempts = 0
  subnet_for_lambda      = var.subnet_for_lambda
  sg_for_lambda          = var.sg_for_lambda
  env                    = var.env
  org                    = var.org
  account                = var.account
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "get_customer_details_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.master_configuration_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_customer_details.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.omningage_details_subresource.id
  lambda_function_name       = module.get_customer_details.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.master_configuration_apis.execution_arn
  create_options_method      = true
}


################################################### GET MASTER CONFIGURATION ####################################################

module "get_master_configuration" {
  source = "../../modules/lambda_function"

  repository_name        = "${var.org}-${var.account}-${var.env}-master-configurations-apis-images"
  image_tag              = "getmasterconfiguration-${var.release_version}"
  function_name          = "master-config-getmasterconfig"
  lambda_role_arn        = var.lambda_role_arn
  maximum_retry_attempts = 0
  subnet_for_lambda      = var.subnet_for_lambda
  sg_for_lambda          = var.sg_for_lambda
  env                    = var.env
  org                    = var.org
  account                = var.account
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "get_master_configuration_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.master_configuration_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_master_configuration.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.omningage_customerid_configuration_subresource.id
  lambda_function_name       = module.get_master_configuration.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.master_configuration_apis.execution_arn
  create_options_method      = true
}


################################################### UPDATE MASTER CONFIGURATION ####################################################

module "update_master_configuration" {
  source = "../../modules/lambda_function"

  repository_name        = "${var.org}-${var.account}-${var.env}-master-configurations-apis-images"
  image_tag              = "updatemasterconfiguration-${var.release_version}"
  function_name          = "master-config-updatemasterconfig"
  lambda_role_arn        = var.lambda_role_arn
  maximum_retry_attempts = 0
  subnet_for_lambda      = var.subnet_for_lambda
  sg_for_lambda          = var.sg_for_lambda
  env                    = var.env
  org                    = var.org
  account                = var.account
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "update_master_configuration_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.master_configuration_apis.id
  http_method                = "PUT"
  lambda_function_invoke_arn = module.update_master_configuration.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.omningage_customerid_configuration_subresource.id
  lambda_function_name       = module.update_master_configuration.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.master_configuration_apis.execution_arn
  create_options_method      = false
}


################################################### GET MASTER CONFIGURATION ####################################################

module "agent_login_logout_report" {
  source = "../../modules/lambda_function"

  repository_name        = "${var.org}-${var.account}-${var.env}-master-configurations-apis-images"
  image_tag              = "agentloginlogoutreport-${var.release_version}"
  function_name          = "master-config-loginlogoutreport"
  lambda_role_arn        = var.lambda_role_arn
  maximum_retry_attempts = 0
  subnet_for_lambda      = var.subnet_for_lambda
  sg_for_lambda          = var.sg_for_lambda
  env                    = var.env
  org                    = var.org
  account                = var.account
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "agent_login_logout_report_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.master_configuration_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.agent_login_logout_report.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.omningage_customerid_report_loginlogout_subresource.id
  lambda_function_name       = module.agent_login_logout_report.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.master_configuration_apis.execution_arn
  create_options_method      = true
}


################################################### GET USERS ####################################################

module "get_users" {
  source = "../../modules/lambda_function"

  repository_name        = "${var.org}-${var.account}-${var.env}-master-configurations-apis-images"
  image_tag              = "getusers-${var.release_version}"
  function_name          = "master-config-getusers"
  lambda_role_arn        = var.lambda_role_arn
  maximum_retry_attempts = 0
  subnet_for_lambda      = var.subnet_for_lambda
  sg_for_lambda          = var.sg_for_lambda
  env                    = var.env
  org                    = var.org
  account                = var.account
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "get_users_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.master_configuration_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_users.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.omningage_customerid_users_subresource.id
  lambda_function_name       = module.get_users.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.master_configuration_apis.execution_arn
  create_options_method      = true
}

module "get_llm_configuration" {
  source = "../../modules/lambda_function"

  repository_name        = "${var.org}-${var.account}-${var.env}-master-configurations-apis-images"
  image_tag              = "getllmconfiguration-${var.release_version}"
  function_name          = "master-config-getllmconfig"
  lambda_role_arn        = var.lambda_role_arn
  maximum_retry_attempts = 0
  subnet_for_lambda      = var.subnet_for_lambda
  sg_for_lambda          = var.sg_for_lambda
  env                    = var.env
  org                    = var.org
  account                = var.account
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "get_llm_configuration_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.master_configuration_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_llm_configuration.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.llm_configuration_subresource.id
  lambda_function_name       = module.get_llm_configuration.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.master_configuration_apis.execution_arn
  create_options_method      = true
}

module "update_llm_configuration" {
  source = "../../modules/lambda_function"

  repository_name        = "${var.org}-${var.account}-${var.env}-master-configurations-apis-images"
  image_tag              = "updatellmconfiguration-${var.release_version}"
  function_name          = "master-config-updatellmconfig"
  lambda_role_arn        = var.lambda_role_arn
  maximum_retry_attempts = 0
  subnet_for_lambda      = var.subnet_for_lambda
  sg_for_lambda          = var.sg_for_lambda
  env                    = var.env
  org                    = var.org
  account                = var.account
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "update_llm_configuration_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.master_configuration_apis.id
  http_method                = "PUT"
  lambda_function_invoke_arn = module.update_llm_configuration.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.llm_configuration_subresource.id
  lambda_function_name       = module.update_llm_configuration.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.master_configuration_apis.execution_arn
  create_options_method      = false
}

module "get_ai_suggestion_customer_list" {
  source = "../../modules/lambda_function"

  repository_name        = "${var.org}-${var.account}-${var.env}-master-configurations-apis-images"
  image_tag              = "getaisuggestioncustomerlist-${var.release_version}"
  function_name          = "master-config-aisuggestioncustlist"
  lambda_role_arn        = var.lambda_role_arn
  maximum_retry_attempts = 0
  subnet_for_lambda      = var.subnet_for_lambda
  sg_for_lambda          = var.sg_for_lambda
  env                    = var.env
  org                    = var.org
  account                = var.account
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "get_ai_suggestion_customer_list_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.master_configuration_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_ai_suggestion_customer_list.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.ai_suggestion_list_subresource.id
  lambda_function_name       = module.get_ai_suggestion_customer_list.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.master_configuration_apis.execution_arn
  create_options_method      = true
}

module "download_user_feedback_report" {
  source = "../../modules/lambda_function"

  repository_name        = "${var.org}-${var.account}-${var.env}-master-configurations-apis-images"
  image_tag              = "downloaduserfeedbackreport-${var.release_version}"
  function_name          = "master-downloadfeedbackreport"
  lambda_role_arn        = var.lambda_role_arn
  maximum_retry_attempts = 0
  subnet_for_lambda      = var.subnet_for_lambda
  sg_for_lambda          = var.sg_for_lambda
  env                    = var.env
  org                    = var.org
  account                = var.account
  env_vars = {
    cacheURL     = var.elasticache_endpoint
    s3bucketname = "${var.org}-${var.account}-${var.env}-data-bucket-002"
  }
}

module "download_user_feedback_report_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.master_configuration_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.download_user_feedback_report.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.download_user_feedback_report_subresource.id
  lambda_function_name       = module.download_user_feedback_report.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.master_configuration_apis.execution_arn
  create_options_method      = true
}

module "get_user_feedback" {
  source = "../../modules/lambda_function"

  repository_name        = "${var.org}-${var.account}-${var.env}-master-configurations-apis-images"
  image_tag              = "getuserfeedback-${var.release_version}"
  function_name          = "master-getuserfeedback"
  lambda_role_arn        = var.lambda_role_arn
  maximum_retry_attempts = 0
  subnet_for_lambda      = var.subnet_for_lambda
  sg_for_lambda          = var.sg_for_lambda
  env                    = var.env
  org                    = var.org
  account                = var.account
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "get_user_feedback_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.master_configuration_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.get_user_feedback.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.get_user_feedback_subresource.id
  lambda_function_name       = module.get_user_feedback.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.master_configuration_apis.execution_arn
  create_options_method      = true
}
###############

module "create_release" {
  source = "../../modules/lambda_function"

  repository_name        = "${var.org}-${var.account}-${var.env}-master-configurations-apis-images"
  image_tag              = "createrelease-${var.release_version}"
  function_name          = "master-config-createrelease"
  lambda_role_arn        = var.lambda_role_arn
  maximum_retry_attempts = 0
  subnet_for_lambda      = var.subnet_for_lambda
  sg_for_lambda          = var.sg_for_lambda
  env                    = var.env
  org                    = var.org
  account                = var.account
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "create_release_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.master_configuration_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.create_release.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.release_subresource.id
  lambda_function_name       = module.create_release.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.master_configuration_apis.execution_arn
  create_options_method      = true
}
############################################### GET RELEASE ####################################################

module "get_releases" {
  source = "../../modules/lambda_function"

  repository_name        = "${var.org}-${var.account}-${var.env}-master-configurations-apis-images"
  image_tag              = "getreleases-${var.release_version}"
  function_name          = "master-config-getreleases"
  lambda_role_arn        = var.lambda_role_arn
  maximum_retry_attempts = 0
  subnet_for_lambda      = var.subnet_for_lambda
  sg_for_lambda          = var.sg_for_lambda
  env                    = var.env
  org                    = var.org
  account                = var.account
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "get_releases_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.master_configuration_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_releases.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.release_subresource.id
  lambda_function_name       = module.get_releases.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.master_configuration_apis.execution_arn
  create_options_method      = false
}


####

module "update_release" {
  source = "../../modules/lambda_function"

  repository_name        = "${var.org}-${var.account}-${var.env}-master-configurations-apis-images"
  image_tag              = "updaterelease-${var.release_version}"
  function_name          = "master-config-updaterelease"
  lambda_role_arn        = var.lambda_role_arn
  maximum_retry_attempts = 0
  subnet_for_lambda      = var.subnet_for_lambda
  sg_for_lambda          = var.sg_for_lambda
  env                    = var.env
  org                    = var.org
  account                = var.account
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "update_release_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.master_configuration_apis.id
  http_method                = "PUT"
  lambda_function_invoke_arn = module.update_release.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.release_subresource.id
  lambda_function_name       = module.update_release.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.master_configuration_apis.execution_arn
  create_options_method      = false
}
#####
module "get_agent_names" {
  source = "../../modules/lambda_function"

  repository_name        = "${var.org}-${var.account}-${var.env}-master-configurations-apis-images"
  image_tag              = "getagentnames-${var.release_version}"
  function_name          = "master-config-getagentnames"
  lambda_role_arn        = var.lambda_role_arn
  maximum_retry_attempts = 0
  subnet_for_lambda      = var.subnet_for_lambda
  sg_for_lambda          = var.sg_for_lambda
  env                    = var.env
  org                    = var.org
  account                = var.account
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "get_agent_names_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.master_configuration_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_agent_names.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.get_agent_names_subresource.id
  lambda_function_name       = module.get_agent_names.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.master_configuration_apis.execution_arn
  create_options_method      = true
}



#####
module "get_release_items" {
  source = "../../modules/lambda_function"

  repository_name        = "${var.org}-${var.account}-${var.env}-master-configurations-apis-images"
  image_tag              = "getreleaseitems-${var.release_version}"
  function_name          = "master-config-getreleaseitems"
  lambda_role_arn        = var.lambda_role_arn
  maximum_retry_attempts = 0
  subnet_for_lambda      = var.subnet_for_lambda
  sg_for_lambda          = var.sg_for_lambda
  env                    = var.env
  org                    = var.org
  account                = var.account
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "get_release_items_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.master_configuration_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_release_items.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.release_items_subresource.id
  lambda_function_name       = module.get_release_items.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.master_configuration_apis.execution_arn
  create_options_method      = false
}



################################################### CREATE RELEASE ITEM ####################################################

module "create_release_item" {
  source = "../../modules/lambda_function"

  repository_name        = "${var.org}-${var.account}-${var.env}-master-configurations-apis-images"
  image_tag              = "createreleaseitem-${var.release_version}"
  function_name          = "master-config-createreleaseitem"
  lambda_role_arn        = var.lambda_role_arn
  maximum_retry_attempts = 0
  subnet_for_lambda      = var.subnet_for_lambda
  sg_for_lambda          = var.sg_for_lambda
  env                    = var.env
  org                    = var.org
  account                = var.account
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "create_release_item_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.master_configuration_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.create_release_item.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.release_items_subresource.id
  lambda_function_name       = module.create_release_item.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.master_configuration_apis.execution_arn
  create_options_method      = true
}


################################################### GET RELEASE ITEMS ####################################################
################################################### UPDATE RELEASE ITEM ####################################################

module "update_release_item" {
  source = "../../modules/lambda_function"

  repository_name        = "${var.org}-${var.account}-${var.env}-master-configurations-apis-images"
  image_tag              = "updatereleaseitem-${var.release_version}"
  function_name          = "master-config-updatereleaseitem"
  lambda_role_arn        = var.lambda_role_arn
  maximum_retry_attempts = 0
  subnet_for_lambda      = var.subnet_for_lambda
  sg_for_lambda          = var.sg_for_lambda
  env                    = var.env
  org                    = var.org
  account                = var.account
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "update_release_item_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.master_configuration_apis.id
  http_method                = "PUT"
  lambda_function_invoke_arn = module.update_release_item.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.release_items_subresource.id
  lambda_function_name       = module.update_release_item.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.master_configuration_apis.execution_arn
  create_options_method      = false
}


################################################### DELETE RELEASE ITEM ####################################################

module "delete_release_item" {
  source = "../../modules/lambda_function"

  repository_name        = "${var.org}-${var.account}-${var.env}-master-configurations-apis-images"
  image_tag              = "deletereleaseitem-${var.release_version}"
  function_name          = "master-config-deletereleaseitem"
  lambda_role_arn        = var.lambda_role_arn
  maximum_retry_attempts = 0
  subnet_for_lambda      = var.subnet_for_lambda
  sg_for_lambda          = var.sg_for_lambda
  env                    = var.env
  org                    = var.org
  account                = var.account
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }

}

module "delete_release_item_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.master_configuration_apis.id
  http_method                = "DELETE"
  lambda_function_invoke_arn = module.delete_release_item.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.release_items_subresource.id
  lambda_function_name       = module.delete_release_item.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.master_configuration_apis.execution_arn
  create_options_method      = false
}

resource "aws_api_gateway_deployment" "master_configuration_apis" {
  rest_api_id = aws_api_gateway_rest_api.master_configuration_apis.id
  description = "Deployment for Master Configuration API"
  depends_on = [
    module.get_customer_details_api,
    module.get_master_configuration_api,
    module.update_master_configuration_api,
    module.agent_login_logout_report_api,
    module.get_users_api,
    module.get_llm_configuration_api,
    module.update_llm_configuration_api,
    module.get_ai_suggestion_customer_list_api,
    module.download_user_feedback_report_api,
    module.get_user_feedback_api,
    module.create_release_item_api,
    module.get_release_items_api,
    module.update_release_item_api,
    module.delete_release_item_api
  ]
  triggers = {
    redeployment = sha1(jsonencode([
      module.get_customer_details_api,
      module.get_master_configuration_api,
      module.update_master_configuration_api,
      module.agent_login_logout_report_api,
      module.get_users_api,
      module.get_llm_configuration_api,
      module.update_llm_configuration_api,
      module.get_ai_suggestion_customer_list_api,
      module.download_user_feedback_report_api,
      module.get_user_feedback_api,
      module.create_release_item_api,
      module.get_release_items_api,
      module.update_release_item_api,
      module.delete_release_item_api
    ]))
  }

  lifecycle {
    create_before_destroy = true
  }

}

resource "aws_api_gateway_stage" "master_configuration_apis" {
  rest_api_id   = aws_api_gateway_rest_api.master_configuration_apis.id
  stage_name    = var.env
  deployment_id = aws_api_gateway_deployment.master_configuration_apis.id
  depends_on    = [aws_api_gateway_deployment.master_configuration_apis]
}

resource "aws_api_gateway_domain_name" "master_configuration_apis" {
  domain_name     = var.custom_master_app_url
  certificate_arn = var.rest_api_acm_arn
  security_policy = "TLS_1_2"

  endpoint_configuration {
    types = ["EDGE"]
  }
}

resource "aws_api_gateway_base_path_mapping" "master_configuration_apis" {
  api_id      = aws_api_gateway_rest_api.master_configuration_apis.id
  stage_name  = aws_api_gateway_stage.master_configuration_apis.stage_name
  domain_name = aws_api_gateway_domain_name.master_configuration_apis.domain_name
}

module "get_crm_data" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getcrmdata-${var.release_version}"
  function_name     = "agent-getCRMData"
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

module "get_crm_data_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_crm_data.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.crm_agent_resource.id
  lambda_function_name       = module.get_crm_data.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "update_crm_data" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "updatecrmdata-${var.release_version}"
  function_name     = "agent-updateCRMData"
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

module "update_crm_data_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "PUT"
  lambda_function_invoke_arn = module.update_crm_data.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.crm_agent_resource.id
  lambda_function_name       = module.update_crm_data.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = false
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "get_app_config" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getapplicationconfigurations-${var.release_version}"
  function_name     = "agent-getappconfig"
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

module "get_app_config_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_app_config.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.configuration_subresource.id
  lambda_function_name       = module.get_app_config.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true

}

module "agent_status_change" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "agentsupervisorstatuschange-${var.release_version}"
  function_name     = "agent-agentstatuschange"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account

  env_vars = {
    DOMAINNAME = replace(aws_apigatewayv2_api.agent_websocket.api_endpoint, "wss://", "")
    STAGE      = var.env
    cacheURL   = var.elasticache_endpoint
  }
}

module "agent_status_change_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "PUT"
  lambda_function_invoke_arn = module.agent_status_change.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.agentstatuschange_subresource.id
  lambda_function_name       = module.agent_status_change.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "get_forwarded_email_address" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getforwardedemailaddress-${var.release_version}"
  function_name     = "agent-getforwardedemailaddress"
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

module "get_forwarded_email_address_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_forwarded_email_address.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.forwarded_email_address_subresource.id
  lambda_function_name       = module.get_forwarded_email_address.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "team_stats" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "agentdashboardteamstatistics-${var.release_version}"
  function_name     = "agent-teamstats"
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

module "team_stats_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.team_stats.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.teamstats_subresource.id
  lambda_function_name       = module.team_stats.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "get_agent_directory" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getagentdirectory-${var.release_version}"
  function_name     = "agent-getdirectory"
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

module "get_agent_directory_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_agent_directory.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.directory_subresource.id
  lambda_function_name       = module.get_agent_directory.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "get_recent_activities" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getagentrecentactivities-${var.release_version}"
  function_name     = "agent-getrecentactivities"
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

module "get_recent_activities_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.get_recent_activities.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.activities_subresource.id
  lambda_function_name       = module.get_recent_activities.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "get_recent_call_records" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getagentrecentcallrecords-${var.release_version}"
  function_name     = "agent-getrecentcallrecords"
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

module "get_recent_call_records_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_recent_call_records.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.outbound_subresource.id
  lambda_function_name       = module.get_recent_call_records.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "get_available_agents" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getavailableagents-${var.release_version}"
  function_name     = "agent-getavailableagents"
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

module "get_available_agents_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_available_agents.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.availability_subresource.id
  lambda_function_name       = module.get_available_agents.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "get_customer_interaction" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getcustomerinteraction-${var.release_version}"
  function_name     = "agent-getcustomerinteraction"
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

module "get_customer_interaction_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_customer_interaction.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.customer_interaction_subresource.id
  lambda_function_name       = module.get_customer_interaction.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "get_message_template" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getmessagetemplate-${var.release_version}"
  function_name     = "agent-getmessagetemplate"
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

module "get_message_template_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_message_template.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.template_subresource.id
  lambda_function_name       = module.get_message_template.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "get_nps_score" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getnpsscore-${var.release_version}"
  function_name     = "agent-getnpsscore"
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

module "get_nps_score_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_nps_score.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.nps_subresource.id
  lambda_function_name       = module.get_nps_score.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "get_security_profile" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getsecurityprofile-${var.release_version}"
  function_name     = "agent-getsecurityprofile"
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

module "get_security_profile_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_security_profile.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.security_profile_subresource.id
  lambda_function_name       = module.get_security_profile.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "get_user_settings" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getusersettings-${var.release_version}"
  function_name     = "agent-getusersettings"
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

module "get_user_settings_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_user_settings.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.setting_subresource.id
  lambda_function_name       = module.get_user_settings.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "get_variable_layout" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getvariablelayout-${var.release_version}"
  function_name     = "agent-getvariablelayout"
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

module "get_variable_layout_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_variable_layout.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.layout_subresource.id
  lambda_function_name       = module.get_variable_layout.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "pushing_attribute_to_ctr" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "pushingattributetoctr-${var.release_version}"
  function_name     = "agent-pushingattributetoctr"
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

module "pushing_attribute_to_ctr_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.pushing_attribute_to_ctr.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.ctr_subresource.id
  lambda_function_name       = module.pushing_attribute_to_ctr.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "update_contact_attributes" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "updatecontactattributes-${var.release_version}"
  function_name     = "agent-updatecontactattributes"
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

module "update_contact_attributes_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "PUT"
  lambda_function_invoke_arn = module.update_contact_attributes.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.ctr_subresource.id
  lambda_function_name       = module.update_contact_attributes.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = false
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "update_survey_for_contact_id" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "updatesurveyforcontactid-${var.release_version}"
  function_name     = "agent-updatesurveyforcontactid"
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

module "update_survey_for_contact_id_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "PUT"
  lambda_function_invoke_arn = module.update_survey_for_contact_id.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.feedback_subresource.id
  lambda_function_name       = module.update_survey_for_contact_id.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true

}

module "update_user_settings" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "updateusersettings-${var.release_version}"
  function_name     = "agent-updateusersettings"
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

module "update_user_settings_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "PUT"
  lambda_function_invoke_arn = module.update_user_settings.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.setting_subresource.id
  lambda_function_name       = module.update_user_settings.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = false
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "destroy_webchat" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "destroywebchat-${var.release_version}"
  function_name     = "agent-destroywebchat"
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

module "destroy_webchat_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "DELETE"
  lambda_function_invoke_arn = module.destroy_webchat.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.web_subresource.id
  lambda_function_name       = module.destroy_webchat.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true


}


module "destroy_whatsapp_chat" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "destroywhatsappchat-${var.release_version}"
  function_name     = "agent-destroywhatsappchat"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    CHAT_DATA_TABLE = var.whatsapp_chat_table
    cacheURL        = var.elasticache_endpoint
  }
}

module "destroy_whatsapp_chat_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "DELETE"
  lambda_function_invoke_arn = module.destroy_whatsapp_chat.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.whatsapp_subresource.id
  lambda_function_name       = module.destroy_whatsapp_chat.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}


module "update_customer_journey" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "updatecustomerjourney-${var.release_version}"
  function_name     = "agent-updatecustomerjourney"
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

module "update_customer_journey_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "PUT"
  lambda_function_invoke_arn = module.update_customer_journey.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.journey_subresource.id
  lambda_function_name       = module.update_customer_journey.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true

}

module "update_customer_journey_authorizer" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "updatecustomerjourney-${var.release_version}"
  function_name     = "agent-updatecustomerjourneyauth"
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

module "update_customer_journey_authorizer_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "PATCH"
  lambda_function_invoke_arn = module.update_customer_journey_authorizer.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.journey_subresource.id
  lambda_function_name       = module.update_customer_journey_authorizer.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = false
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "get_customer_detail" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getcustomerdetail-${var.release_version}"
  function_name     = "agent-getcustomerdetail"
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

module "get_customer_detail_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_customer_detail.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.customer_subresource.id
  lambda_function_name       = module.get_customer_detail.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true

}

module "get_email_thread_function" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getemailthreadfunction-${var.release_version}"
  function_name     = "agent-getemailthreadfunction"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account

  env_vars = {
    EmailBucket = var.email_bucket_name
    cacheURL    = var.elasticache_endpoint
  }
}

module "get_email_thread_function_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_email_thread_function.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.transcript_subresource.id
  lambda_function_name       = module.get_email_thread_function.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "create_favourite_contacts" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "createfavouritecontacts-${var.release_version}"
  function_name     = "agent-createfavcontacts"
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

module "create_favourite_contacts_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.create_favourite_contacts.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.favourite_subresource.id
  lambda_function_name       = module.create_favourite_contacts.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "delete_favourite_contacts" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "deletefavouritecontacts-${var.release_version}"
  function_name     = "agent-deletefavcontacts"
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

module "delete_favourite_contacts_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "DELETE"
  lambda_function_invoke_arn = module.delete_favourite_contacts.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.favourite_subresource.id
  lambda_function_name       = module.delete_favourite_contacts.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = false
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "get_favourite_contacts" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getfavouritecontacts-${var.release_version}"
  function_name     = "agent-getfavcontacts"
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

module "get_favourite_contacts_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_favourite_contacts.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.favourite_subresource.id
  lambda_function_name       = module.get_favourite_contacts.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = false
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "call_recording" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "callrecording-${var.release_version}"
  function_name     = "agent-callrecording"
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

module "call_recording_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.call_recording.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.recording_subresource.id
  lambda_function_name       = module.call_recording.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "get_wrapup_and_Tags" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getwrapupandtags-${var.release_version}"
  function_name     = "agent-getwrapupandtags"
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

# output "lambda_function_invoke_arn" {
#   value = module.get_wrapup_and_Tags.lambda_function_invoke_arn
# }

module "get_wrapup_and_Tags_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_wrapup_and_Tags.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.getwrapupandtags_subresource.id
  lambda_function_name       = module.get_wrapup_and_Tags.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}


module "update_contact_notes" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "updatecontactnotes-${var.release_version}"
  function_name     = "agent-updatecontactnotes"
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

module "update_contact_notes_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                  = "POST"
  lambda_function_invoke_arn   = module.update_contact_notes.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.updatecontactnotes_subresource.id
  lambda_function_name         = module.update_contact_notes.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  api_gateway_integration_type = "AWS"
  create_options_method        = true
  authorization_type           = "CUSTOM"
  authorizer_id                = aws_api_gateway_authorizer.agent-auth-api.id

}

module "update_contact_wrapup_and_tags" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "updatecontactwrapupandtags-${var.release_version}"
  function_name     = "agent-updatecontactwt"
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

module "update_contact_wrapup_and_tags_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                  = "POST"
  lambda_function_invoke_arn   = module.update_contact_wrapup_and_tags.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.updatecontactwrapupandtags_subresource.id
  lambda_function_name         = module.update_contact_wrapup_and_tags.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  api_gateway_integration_type = "AWS"
  create_options_method        = true
  authorization_type           = "CUSTOM"
  authorizer_id                = aws_api_gateway_authorizer.agent-auth-api.id

}


module "get_queues" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getqueues-${var.release_version}"
  function_name     = "agent-getqueues"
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

module "get_queues_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_queues.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.queue_subresource.id
  lambda_function_name       = module.get_queues.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "get_presigned_url" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getpresignedurl-${var.release_version}"
  function_name     = "agent-getpresignedurl"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account

  env_vars = {
    EmailBucket = var.email_bucket_name
    omniChatBucket = var.data_bucket_name
    cacheURL    = var.elasticache_endpoint
  }
}

module "get_presigned_url_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_presigned_url.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.presignedurl_subresource.id
  lambda_function_name       = module.get_presigned_url.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}


module "upload_object_s3" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "uploadobjects3-${var.release_version}"
  function_name     = "agent-uploadobjects3"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    UploadBucket = var.email_bucket_name
    omniChatBucket = var.data_bucket_name
    cacheURL     = var.elasticache_endpoint
  }
}

module "upload_object_s3_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.upload_object_s3.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.attachment_subresource.id
  lambda_function_name       = module.upload_object_s3.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "aws_supported_language" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "awssupportedlanguage-${var.release_version}"
  function_name     = "agent-awssupportedlanguage"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account

  env_vars = {
    bucket   = var.data_bucket_name
    key      = var.language_bucket_key
    cacheURL = var.elasticache_endpoint
  }
}

module "aws_supported_language_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                  = "GET"
  lambda_function_invoke_arn   = module.aws_supported_language.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.translation_resource.id
  lambda_function_name         = module.aws_supported_language.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  api_gateway_integration_type = "AWS"
  create_options_method        = true
  authorization_type           = "CUSTOM"
  authorizer_id                = aws_api_gateway_authorizer.agent-auth-api.id

}


module "teams_notification" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "teamsnotification-${var.release_version}"
  function_name     = "agent-teamsnotification"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    DOMAINNAME = replace(aws_apigatewayv2_api.agent_websocket.api_endpoint, "wss://", "")
    STAGE      = var.env
    cacheURL   = var.elasticache_endpoint
  }
}

module "teams_notification_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.teams_notification.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.teams_resource.id
  lambda_function_name       = module.teams_notification.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true

}

module "agent_login_logout_feedback" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "agentloginlogoutfeedback-${var.release_version}"
  function_name     = "agent-agntlginlgotfb"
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

module "agent_login_logout_feedback_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.agent_login_logout_feedback.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.loginlogoutfeedback_subresource.id
  lambda_function_name       = module.agent_login_logout_feedback.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}


module "update_inbound_email_status" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "updateinboundemailstatus-${var.release_version}"
  function_name     = "agent-updateinboundemlsts"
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

module "update_inbound_email_status_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.update_inbound_email_status.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.status_subresource.id
  lambda_function_name       = module.update_inbound_email_status.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "initiate_task" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "initiatetask-${var.release_version}"
  function_name     = "agent-initiatetask"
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

module "initiate_task_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.initiate_task.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.task_resource.id
  lambda_function_name       = module.initiate_task.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "get_agents_info" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getagentsinfo-${var.release_version}"
  function_name     = "agent-getagentsinfo"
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

module "get_agents_info_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_agents_info.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.getallagents_subresource.id
  lambda_function_name       = module.get_agents_info.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "send_message_with_twilio" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "sendmessagewithtwilio-${var.release_version}"
  function_name     = "agent-sndmsgwithtwilio"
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

module "send_message_with_twilio_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                  = "POST"
  lambda_function_invoke_arn   = module.send_message_with_twilio.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.sms_resource.id
  lambda_function_name         = module.send_message_with_twilio.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  api_gateway_integration_type = "AWS"
  create_options_method        = true
  authorization_type           = "CUSTOM"
  authorizer_id                = aws_api_gateway_authorizer.agent-auth-api.id

}

module "get_organization_for_sms" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getorganizationforsms-${var.release_version}"
  function_name     = "agent-getorgforsms"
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

module "get_organization_for_sms_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                  = "GET"
  lambda_function_invoke_arn   = module.get_organization_for_sms.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.organization_resource.id
  lambda_function_name         = module.get_organization_for_sms.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  api_gateway_integration_type = "AWS"
  create_options_method        = true
  authorization_type           = "CUSTOM"
  authorizer_id                = aws_api_gateway_authorizer.agent-auth-api.id

}

module "get_sms_history" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getsmshistory-${var.release_version}"
  function_name     = "agent-getsmshistory"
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

module "get_sms_history_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                  = "GET"
  lambda_function_invoke_arn   = module.get_sms_history.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.sms_resource.id
  lambda_function_name         = module.get_sms_history.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method        = false
  api_gateway_integration_type = "AWS"
  authorization_type           = "CUSTOM"
  authorizer_id                = aws_api_gateway_authorizer.agent-auth-api.id

}

module "get_outbound_sms_ddi" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getoutboundsmsddi-${var.release_version}"
  function_name     = "agent-getoutboundsmsddi"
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

module "get_outbound_sms_ddi_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_outbound_sms_ddi.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.DDI_subresource.id
  lambda_function_name       = module.get_outbound_sms_ddi.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "retrieve_sqs_data" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "retrievesqsdata-${var.release_version}"
  function_name     = "agent-retrievesqsdata"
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

module "retrieve_sqs_data_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.retrieve_sqs_data.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.retrievesqsdata_subresource.id
  lambda_function_name       = module.retrieve_sqs_data.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "create_loginlogout_event" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "createloginlogoutevent-${var.release_version}"
  function_name     = "agent-createlginlgotevt"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account

  env_vars = {
    sqsURL   = var.login_logout_sqs_url
    snsARN   = var.login_logout_sns_arn
    cacheURL = var.elasticache_endpoint
  }
}

module "create_loginlogout_event_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.create_loginlogout_event.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.loginLogout_subresource.id
  lambda_function_name       = module.create_loginlogout_event.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "upload_avatar_agent" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "uploadavataragent-${var.release_version}"
  function_name     = "agent-uploadavataragent"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    uploadBucket = var.data_bucket_name
    cacheURL     = var.elasticache_endpoint
  }
}

module "upload_avatar_agent_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.upload_avatar_agent.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.avatar_subresource.id
  lambda_function_name       = module.upload_avatar_agent.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "get_all_agent_status" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getallagentstatus-${var.release_version}"
  function_name     = "agent-getallagentstatus"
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

module "get_all_agent_status_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_all_agent_status.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.getallagentstatus_subresource.id
  lambda_function_name       = module.get_all_agent_status.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "get_queues_stats_agent_dashboard" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getqueuesstatsagentdashboard-${var.release_version}"
  function_name     = "agent-getqueuesstsagntdb"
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

module "get_queues_stats_agent_dashboard_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.get_queues_stats_agent_dashboard.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.getQueuesStatsagentDashboard_subresource.id
  lambda_function_name       = module.get_queues_stats_agent_dashboard.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "create_crm_lite_data" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "createcrmlitedata-${var.release_version}"
  function_name     = "agent-createcrmlitedata"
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

module "create_crm_lite_data_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.create_crm_lite_data.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.crmlitedata_subresource.id
  lambda_function_name       = module.create_crm_lite_data.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "get_crm_lite_data" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getcrmlitedata-${var.release_version}"
  function_name     = "agent-getcrmlitedata"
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

module "get_crm_lite_data_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_crm_lite_data.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.crmlitedata_subresource.id
  lambda_function_name       = module.get_crm_lite_data.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = false
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "get_crm_lite_agent" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getcrmliteagent-${var.release_version}"
  function_name     = "agent-getcrmliteagent"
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

module "get_crm_lite_agent_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_crm_lite_agent.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.getcrmliteagent_subresource.id
  lambda_function_name       = module.get_crm_lite_agent.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "customer_instance_configuration" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "customerinstanceconfiguration-${var.release_version}"
  function_name     = "agent-custinstconfig"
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

module "customer_instance_configuration_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.customer_instance_configuration.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.customerinstanceconfiguration_subresource.id
  lambda_function_name       = module.customer_instance_configuration.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "agent_chat_translation" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "agentchattranslation-${var.release_version}"
  function_name     = "agent-agentchattranslation"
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

module "agent_chat_translation_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.agent_chat_translation.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.translation_chat_subresource.id
  lambda_function_name       = module.agent_chat_translation.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "get_listworkflows" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getlistworkflows-${var.release_version}"
  function_name     = "agent-getlistworkflows"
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

module "get_listworkflows_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.get_listworkflows.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.workflows_subresource.id
  lambda_function_name       = module.get_listworkflows.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "translate_historical_messages" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "translatehistoricalmessages-${var.release_version}"
  function_name     = "agent-translatehistmsg"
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

module "translate_historical_messages_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.translate_historical_messages.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.historical_translation_chat_subresource.id
  lambda_function_name       = module.translate_historical_messages.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "get_performance" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getperformance-${var.release_version}"
  function_name     = "agent-getperformance"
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

module "get_performance_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_performance.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.performance_subresource.id
  lambda_function_name       = module.get_performance.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "agent_status_notification" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "agentstatusnotification-${var.release_version}"
  function_name     = "agent-agentstatusnotification"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account

  env_vars = {
    DOMAINNAME = replace(aws_apigatewayv2_api.agent_websocket.api_endpoint, "wss://", "")
    STAGE      = var.env
    cacheURL   = var.elasticache_endpoint
  }
}

module "agent_status_notification_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.agent_status_notification.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.notification_subresource.id
  lambda_function_name       = module.agent_status_notification.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "agent_to_agent_call" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "agenttoagentcall-${var.release_version}"
  function_name     = "agent-agenttoagentcall"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account

  env_vars = {
    cacheURL   = var.elasticache_endpoint
    appSyncUrl = var.appsync_url
    region     = "${data.aws_region.current.name}"
  }
}

module "agent_to_agent_call_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.agent_to_agent_call.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.agenttoagentcall_subresource.id
  lambda_function_name       = module.agent_to_agent_call.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "get_average_handle_time" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getaveragehandletime-${var.release_version}"
  function_name     = "agent-getaveragehandletime"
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

module "get_average_handle_time_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_average_handle_time.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.aht_dashboard_subresource.id
  lambda_function_name       = module.get_average_handle_time.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "get_agent_availability" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getagentavailability-${var.release_version}"
  function_name     = "agent-getagentavailability"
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

module "get_agent_availability_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_agent_availability.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.agentavailability_dashboard_subresource.id
  lambda_function_name       = module.get_agent_availability.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "get_contact_statistics" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getcontactstatistics-${var.release_version}"
  function_name     = "agent-getcontactstats"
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

module "get_contact_statistics_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_contact_statistics.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.contactStatistics_dashboard_subresource.id
  lambda_function_name       = module.get_contact_statistics.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "get_meta_data" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getmetadata-${var.release_version}"
  function_name     = "agent-getmetadata"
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

module "get_meta_data_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_meta_data.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.metadata_subresource.id
  lambda_function_name       = module.get_meta_data.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "save_meta_data" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "savemetadata-${var.release_version}"
  function_name     = "agent-savemetadata"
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

module "save_meta_data_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.save_meta_data.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.metadata_subresource.id
  lambda_function_name       = module.save_meta_data.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  add_request_parameters     = true
  request_parameters = {
    "integration.request.header.X-Amz-Invocation-Type" = "'Event'"
  }
  api_gateway_integration_type = "AWS"
  create_options_method        = false
  authorization_type           = "CUSTOM"
  authorizer_id                = aws_api_gateway_authorizer.agent-auth-api.id

}

module "email_notification" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "emailnotification-${var.release_version}"
  function_name     = "agent-emailnotification"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    appSyncUrl = var.appsync_url
    region     = "${data.aws_region.current.name}"
    cacheURL   = var.elasticache_endpoint
  }
}

module "master_configuration" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getmasterconfiguration-${var.release_version}"
  function_name     = "agent-getmasterconfig"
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

module "master_configuration_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.master_configuration.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.master_configuration_subresource.id
  lambda_function_name       = module.master_configuration.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}


module "get_dashboard" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getdashboard-${var.release_version}"
  function_name     = "agent-getdashboard"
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

module "get_dashboard_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_dashboard.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.dashboard_routingprofile_subresource.id
  lambda_function_name       = module.get_dashboard.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

module "handle_save_meta_data" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "handlesavemetadatadlqdata-${var.release_version}"
  function_name     = "agent-handlesavemetadata"
  lambda_timeout    = 360
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account

  env_vars = {
    sqsURL   = var.save_metadata_sqs_url
    cacheURL = var.elasticache_endpoint
  }
}

module "send_email_v2" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "sendemailv2-${var.release_version}"
  function_name     = "agent-sendemailv2"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  lambda_timeout    = 300
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account

  env_vars = {
    EmailBucketV2 = var.email_bucket_name
    cacheURL      = var.elasticache_endpoint
  }
}

module "send_email_v2_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.send_email_v2.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.email_subresource.id
  lambda_function_name       = module.send_email_v2.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

resource "aws_lambda_event_source_mapping" "send_email_v2_sqs" {
  event_source_arn = "arn:aws:sqs:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:${var.outbound_email_sqs_name}"
  enabled          = true
  function_name    = module.send_email_v2.lambda_function_arn
  batch_size       = 1
  scaling_config {
    maximum_concurrency = 3
  }
  depends_on = [module.send_email_v2]
}

module "send_tweet" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "sendtweet-${var.release_version}"
  function_name     = "agent-sendtweet"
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

module "send_tweet_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.send_tweet.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.tweet_subresource.id
  lambda_function_name       = module.send_tweet.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

module "get_customer_profiles" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getcustomerprofiles-${var.release_version}"
  function_name     = "agent-getcustomerprofiles"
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

module "get_customer_profiles_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.get_customer_profiles.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.get_customer_profiles_subresource.id
  lambda_function_name       = module.get_customer_profiles.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

module "search_cases" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "searchcases-${var.release_version}"
  function_name     = "agent-searchcases"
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

module "search_cases_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.search_cases.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.search_cases_resource.id
  lambda_function_name       = module.search_cases.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

module "get_case" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getcase-${var.release_version}"
  function_name     = "agent-getcase"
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

module "get_case_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.get_case.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.get_case_resource.id
  lambda_function_name       = module.get_case.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

module "update_case" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "updatecase-${var.release_version}"
  function_name     = "agent-updatecase"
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

module "update_case_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "PUT"
  lambda_function_invoke_arn = module.update_case.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.update_case_subresource.id
  lambda_function_name       = module.update_case.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

module "create_case" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "createcase-${var.release_version}"
  function_name     = "agent-createcase"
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

module "create_case_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.create_case.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.create_case_resource.id
  lambda_function_name       = module.create_case.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

module "get_cases_template_list" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getcasestemplatelist-${var.release_version}"
  function_name     = "agent-getcasestemplatelist"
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

module "get_cases_template_list_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.get_cases_template_list.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.get_cases_template_list_resource.id
  lambda_function_name       = module.get_cases_template_list.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

module "get_cases_template" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getcasestemplate-${var.release_version}"
  function_name     = "agent-getcasestemplate"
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

module "get_cases_template_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.get_cases_template.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.get_cases_template_subresource.id
  lambda_function_name       = module.get_cases_template.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

module "create_related_items" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "createrelateditems-${var.release_version}"
  function_name     = "agent-createrelateditems"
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

module "create_related_items_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.create_related_items.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.create_related_items_subresource.id
  lambda_function_name       = module.create_related_items.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

module "get_routingprofile_queues" {
  source            = "../../modules/lambda_function"
  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getroutingprofilequeues-${var.release_version}"
  function_name     = "agent-getroutingprofilequeues"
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
module "get_routingprofile_queues_api" {
  source                     = "../../modules/api_gateway"
  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_routingprofile_queues.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.routingprofile_queues_subresource.id
  lambda_function_name       = module.get_routingprofile_queues.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

module "search_related_items" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "searchrelateditems-${var.release_version}"
  function_name     = "agent-searchrelateditems"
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

module "search_related_items_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.search_related_items.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.search_related_items_subresource.id
  lambda_function_name       = module.search_related_items.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

module "delete_related_item" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "deleterelateditem-${var.release_version}"
  function_name     = "agent-deleterelateditem"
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

module "delete_related_item_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "DELETE"
  lambda_function_invoke_arn = module.delete_related_item.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.delete_related_item_subresource.id
  lambda_function_name       = module.delete_related_item.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

module "get_twitter_transcript" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "gettwittertranscript-${var.release_version}"
  function_name     = "agent-gettwittertranscript"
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

module "get_twitter_transcript_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_twitter_transcript.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.twitter_transcript_resource.id
  lambda_function_name       = module.get_twitter_transcript.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

module "get_contact_details" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getcontactdetails-${var.release_version}"
  function_name     = "agent-getcontactdetails"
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

module "get_contact_details_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.get_contact_details.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.get_contact_details_subresource.id
  lambda_function_name       = module.get_contact_details.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

module "search_cases_for_contact" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "searchcasesforcontact-${var.release_version}"
  function_name     = "agent-searchcasesforcontact"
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

module "search_cases_for_contact_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.search_cases_for_contact.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.search_cases_for_contact_subresource.id
  lambda_function_name       = module.search_cases_for_contact.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

module "get_case_audit_events" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getcaseauditevents-${var.release_version}"
  function_name     = "agent-getcaseauditevents"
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

module "get_case_audit_events_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.get_case_audit_events.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.get_case_audit_events_subresource.id
  lambda_function_name       = module.get_case_audit_events.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

module "get_avatar_agent" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getavataragent-${var.release_version}"
  function_name     = "agent-getavataragent"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    uploadBucket = var.data_bucket_name
    cacheURL     = var.elasticache_endpoint
  }
}

module "get_avatar_agent_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_avatar_agent.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.avatar_agent_subresource.id
  lambda_function_name       = module.get_avatar_agent.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "get_contact_summary" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getcontactsummary-${var.release_version}"
  function_name     = "agent-getcontactsummary"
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

module "get_contact_summary_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_contact_summary.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.contact_summary_subresource.id
  lambda_function_name       = module.get_contact_summary.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "get_weekly_avg_email_stats" {
  source = "../../modules/lambda_function"

  repository_name        = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag              = "getweeklyavgemailstats-${var.release_version}"
  function_name          = "agent-getweeklyavgemailstats"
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


module "get_weekly_avg_email_stats_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.get_weekly_avg_email_stats.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.weekly_avg_email_stats_resource.id
  lambda_function_name       = module.get_weekly_avg_email_stats.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "get_announcements" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getannouncements-${var.release_version}"
  function_name     = "agent-getannouncements"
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

module "get_announcements_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.get_announcements.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.get_announcements_subresource.id
  lambda_function_name       = module.get_announcements.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "get_evaluation_forms" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getevaluationforms-${var.release_version}"
  function_name     = "agent-getevaluationforms"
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

module "get_evaluation_forms_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_evaluation_forms.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.evaluation_forms_resource.id
  lambda_function_name       = module.get_evaluation_forms.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}


module "remove_agent_avatar" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "removeagentavatar-${var.release_version}"
  function_name     = "agent-removeagentavatar"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    uploadBucket = var.data_bucket_name
    cacheURL     = var.elasticache_endpoint
  }
}

module "remove_agent_avatar_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "DELETE"
  lambda_function_invoke_arn = module.remove_agent_avatar.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.remove_agent_avatar_subresource.id
  lambda_function_name       = module.remove_agent_avatar.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

module "get_task_templates_list" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "gettasktemplateslist-${var.release_version}"
  function_name     = "agent-gettasktemplateslist"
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

module "get_task_templates_list_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_task_templates_list.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.get_task_templates_list_subresource.id
  lambda_function_name       = module.get_task_templates_list.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

module "get_task_template" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "gettasktemplate-${var.release_version}"
  function_name     = "agent-gettasktemplate"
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

module "get_task_template_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_task_template.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.get_task_template_subresource.id
  lambda_function_name       = module.get_task_template.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}


module "save_user_feedback" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "saveuserfeedback-${var.release_version}"
  function_name     = "agent-saveUserFeedback"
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

module "save_user_feedback_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.save_user_feedback.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.save_user_feedback_subresource.id
  lambda_function_name       = module.save_user_feedback.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

module "get_connect_emails_list" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getconnectemailslist-${var.release_version}"
  function_name     = "agent-getconnectemailslist"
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

module "get_connect_emails_list_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_connect_emails_list.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.get_connect_emails_list_subresource.id
  lambda_function_name       = module.get_connect_emails_list.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

module "update_phone_book" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "updatephonebook-${var.release_version}"
  function_name     = "agent-updatephonebook"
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

module "update_phone_book_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.update_phone_book.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.update_phone_book_subresource.id
  lambda_function_name       = module.update_phone_book.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "delete_phone_book" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "deletephonebook-${var.release_version}"
  function_name     = "agent-deletephonebook"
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

module "delete_phone_book_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "DELETE"
  lambda_function_invoke_arn = module.delete_phone_book.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.update_phone_book_subresource.id
  lambda_function_name       = module.delete_phone_book.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = false
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}



module "get_releases_notes" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getreleasesnotes-${var.release_version}"
  function_name     = "agent-getreleasesnotes"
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

module "get_releases_notes_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_releases_notes.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.get_releases_notes_subresource.id
  lambda_function_name       = module.get_releases_notes.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

module "get_agent_permissions_associations" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getagentpermissionsassociations-${var.release_version}"
  function_name     = "agent-getpermissionsassociations"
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

module "get_agent_permissions_associations_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.get_agent_permissions_associations.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.permissions_associations_subresource.id
  lambda_function_name       = module.get_agent_permissions_associations.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}
##########################


###################################################################################
## Module for Get Internal Call Logs Lambda and API Gateway Integration

module "get_internal_callLogs" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getinternalcalllogs-${var.release_version}"
  function_name     = "agent-getinternalcalllogs"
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

module "get_internal_call_logs_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_internal_callLogs.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.get_internal_call_logs_subresource.id
  lambda_function_name       = module.get_internal_callLogs.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

###################################################################################
## Module for Get Internal Call Logs History Lambda and API Gateway Integration

module "get_internal_callLogs_history" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getinternalcalllogshistory-${var.release_version}"
  function_name     = "agent-getinternalcalllogshistory"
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

module "get_internal_call_logs_history_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.get_internal_callLogs_history.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.get_internal_call_logs_history_subresource.id
  lambda_function_name       = module.get_internal_callLogs_history.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

################################################################################

module "delete_callLogs" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "deletecalllogs-${var.release_version}"
  function_name     = "agent-deletecalllogs"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  lambda_timeout    = 20
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "delete_callLogs_eventbridge" {
  source = "../../modules/event_bridge"

  env                  = var.env
  org                  = var.org
  account              = var.account
  event_name           = "deletecalllogs"
  schedule_expression  = "rate(60 minutes)"
  lambda_function_arn  = module.delete_callLogs.lambda_function_arn
  lambda_function_name = module.delete_callLogs.lambda_function_name
  depends_on           = [module.delete_callLogs]
}



###################################################################################
# Module for Check Connected Calls Lambda and API Gateway Integration
module "update_internal_call_Status" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "updateinternalcallstatus-${var.release_version}"
  function_name     = "agent-updateinternalcallstatus"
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

module "update_internal_call_Status_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.update_internal_call_Status.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.update_internal_call_status_subresource.id
  lambda_function_name       = module.update_internal_call_Status.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

###################################################################################

########################################  CRM FORM APIs  ##########################################

module "get_crm_form" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getcrmform-${var.release_version}"
  function_name     = "agent-getcrmform"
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

module "get_crm_form_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_crm_form.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.crmform_resource.id
  lambda_function_name       = module.get_crm_form.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

module "get_crm_form_list" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getcrmformlist-${var.release_version}"
  function_name     = "agent-getcrmformlist"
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

module "get_crm_form_list_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.get_crm_form_list.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.crmform_list_resource.id
  lambda_function_name       = module.get_crm_form_list.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

module "update_crm_form_data" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "updatecrmformdata-${var.release_version}"
  function_name     = "agent-updatecrmformdata"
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

module "update_crm_form_data_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.update_crm_form_data.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.crmformdata_resource.id
  lambda_function_name       = module.update_crm_form_data.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

module "get_crm_form_data" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-agent-apis-images"
  image_tag         = "getcrmformdata-${var.release_version}"
  function_name     = "agent-getcrmformdata"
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

module "get_crm_form_data_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_crm_form_data.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.crmformdata_resource.id
  lambda_function_name       = module.get_crm_form_data.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = false
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

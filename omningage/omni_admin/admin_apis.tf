data "aws_region" "current" {}

module "publish_announcement" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "publishannouncements-${var.release_version}"
  function_name     = "admin-publishannouncement"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account

  env_vars = {
    DOMAINNAME = var.agent_websocket_api_endpoint
    STAGE      = var.env
    cacheURL   = var.elasticache_endpoint
    queueUrl   = "https://sqs.${data.aws_region.current.name}.amazonaws.com/${data.aws_caller_identity.current.account_id}/${var.announcement_sqs_name}"
  }
}

resource "aws_lambda_event_source_mapping" "announcement_sqs" {
  event_source_arn = "arn:aws:sqs:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:${var.announcement_sqs_name}"
  enabled          = true
  function_name    = module.publish_announcement.lambda_function_arn
  batch_size       = 10
  depends_on       = [module.publish_announcement]
}


###########################################################
module "delete_announcement" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "deleteannouncement-${var.release_version}"
  function_name     = "admin-deleteAnnouncement"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account

  env_vars = {
    cacheURL   = var.elasticache_endpoint
    DOMAINNAME = var.agent_websocket_api_endpoint #replace(module.omni_connect.agent_websocket_api_endpoint, "wss://", "")
    STAGE      = var.env
    queueUrl = "https://sqs.${data.aws_region.current.name}.amazonaws.com/${data.aws_caller_identity.current.account_id}/${var.admin_audit_logs_sqs_name}"
  }
}

module "delete_announcement_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "DELETE"
  lambda_function_invoke_arn = module.delete_announcement.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.announcement_resource.id
  lambda_function_name       = module.delete_announcement.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "get_announcement" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getannouncement-${var.release_version}"
  function_name     = "admin-getannouncement"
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

module "get_announcement_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_announcement.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.announcement_resource.id
  lambda_function_name       = module.get_announcement.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = false
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}


module "update_announcement" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "updateannouncement-${var.release_version}"
  function_name     = "admin-updateannouncement"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    cacheURL   = var.elasticache_endpoint
    queueUrl   = "https://sqs.${data.aws_region.current.name}.amazonaws.com/${data.aws_caller_identity.current.account_id}/${var.announcement_sqs_name}"
    auditSQSurl = "https://sqs.${data.aws_region.current.name}.amazonaws.com/${data.aws_caller_identity.current.account_id}/${var.admin_audit_logs_sqs_name}"
    DOMAINNAME = var.agent_websocket_api_endpoint #replace(module.omni_connect.agent_websocket_api_endpoint, "wss://", "")
    STAGE      = var.env
  }
}

module "update_announcement_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.update_announcement.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.announcement_resource.id
  lambda_function_name       = module.update_announcement.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = false
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "create_announcement" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "createannouncement-${var.release_version}"
  function_name     = "admin-createannouncement"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    cacheURL = var.elasticache_endpoint
    queueUrl = "https://sqs.${data.aws_region.current.name}.amazonaws.com/${data.aws_caller_identity.current.account_id}/${var.announcement_sqs_name}"
    auditSQSurl = "https://sqs.${data.aws_region.current.name}.amazonaws.com/${data.aws_caller_identity.current.account_id}/${var.admin_audit_logs_sqs_name}"
  }
}

module "create_announcement_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "PUT"
  lambda_function_invoke_arn = module.create_announcement.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.announcement_resource.id
  lambda_function_name       = module.create_announcement.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = false
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

######################### Permission Association APIs #####################################

module "get_permissions" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getpermissions-${var.release_version}"
  function_name     = "admin-getpermissions"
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

module "get_permissions_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_permissions.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.permissions_resource.id
  lambda_function_name       = module.get_permissions.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "get_permissions_associations" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getpermissionsassociations-${var.release_version}"
  function_name     = "admin-getpermissionsassociations"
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

module "get_permissions_associations_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_permissions_associations.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.permissions_associations_resource.id
  lambda_function_name       = module.get_permissions_associations.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "update_permissions_associations" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "updatepermissionsassociations-${var.release_version}"
  function_name     = "admin-updatepermissionsassociations"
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

module "update_permissions_associations_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.update_permissions_associations.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.permissions_associations_resource.id
  lambda_function_name       = module.update_permissions_associations.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = false
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

#############################################################################################

module "get_application_configurations" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getapplicationconfigurations-${var.release_version}"
  function_name     = "admin-getappconfig"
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

module "get_application_configurations_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_application_configurations.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.getapplicationconfigurations_resource.id
  lambda_function_name       = module.get_application_configurations.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "update_email_settings" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "updateemailsettings-${var.release_version}"
  function_name     = "admin-updateemailsettings"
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

module "update_email_settings_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "PATCH"
  lambda_function_invoke_arn   = module.update_email_settings.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.emailsettings_resource.id
  lambda_function_name         = module.update_email_settings.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}


module "get_email_settings" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getemailsettings-${var.release_version}"
  function_name     = "admin-getemailsettings"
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

module "get_email_settings_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "GET"
  lambda_function_invoke_arn   = module.get_email_settings.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.emailsettings_resource.id
  lambda_function_name         = module.get_email_settings.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = false
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}


module "get_variable_layout" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getvariablelayout-${var.release_version}"
  function_name     = "admin-getvariablelayout"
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

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "GET"
  lambda_function_invoke_arn   = module.get_variable_layout.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.getvariablelayout_resource.id
  lambda_function_name         = module.get_variable_layout.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}


module "update_variable_layout" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "updatevariablelayout-${var.release_version}"
  function_name     = "admin-updatevariablelayout"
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

module "update_variable_layout_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "POST"
  lambda_function_invoke_arn   = module.update_variable_layout.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.updatevariablelayout_resource.id
  lambda_function_name         = module.update_variable_layout.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}


module "delete_message_template" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "deletemessagetemplate-${var.release_version}"
  function_name     = "admin-deletemessagetemplate"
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

module "delete_message_template_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "DELETE"
  lambda_function_invoke_arn   = module.delete_message_template.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.messagetemplate_resource.id
  lambda_function_name         = module.delete_message_template.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}


module "get_message_template" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getmessagetemplate-${var.release_version}"
  function_name     = "admin-getmessagetemplate"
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

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "GET"
  lambda_function_invoke_arn   = module.get_message_template.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.messagetemplate_resource.id
  lambda_function_name         = module.get_message_template.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = false
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "update_message_template" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "updatemessagetemplate-${var.release_version}"
  function_name     = "admin-updatemessagetemplate"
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

module "update_message_template_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "POST"
  lambda_function_invoke_arn   = module.update_message_template.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.messagetemplate_resource.id
  lambda_function_name         = module.update_message_template.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = false
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "create_message_template" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "createmessagetemplate-${var.release_version}"
  function_name     = "admin-createmessagetemplate"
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

module "create_message_template_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "PUT"
  lambda_function_invoke_arn   = module.create_message_template.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.messagetemplate_resource.id
  lambda_function_name         = module.create_message_template.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = false
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "delete_organization" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "deleteorganization-${var.release_version}"
  function_name     = "admin-deleteorganization"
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

module "delete_organization_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "DELETE"
  lambda_function_invoke_arn   = module.delete_organization.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.organization_resource.id
  lambda_function_name         = module.delete_organization.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "get_organization" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getorganization-${var.release_version}"
  function_name     = "admin-getorganization"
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

module "get_organization_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "GET"
  lambda_function_invoke_arn   = module.get_organization.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.organization_resource.id
  lambda_function_name         = module.get_organization.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = false
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "update_organization" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "updateorganization-${var.release_version}"
  function_name     = "admin-updateorganization"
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

module "update_organization_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "POST"
  lambda_function_invoke_arn   = module.update_organization.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.organization_resource.id
  lambda_function_name         = module.update_organization.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = false
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "create_organization" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "createorganization-${var.release_version}"
  function_name     = "admin-createOrganization"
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

module "create_organization_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "PUT"
  lambda_function_invoke_arn   = module.create_organization.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.organization_resource.id
  lambda_function_name         = module.create_organization.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = false
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "delete_organization_ddi" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "deleteorganizationddi-${var.release_version}"
  function_name     = "admin-deleteorganizationddi"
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

module "delete_organization_ddi_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "DELETE"
  lambda_function_invoke_arn   = module.delete_organization_ddi.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.organizationddi_resource.id
  lambda_function_name         = module.delete_organization_ddi.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "get_organization_ddi" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getorganizationddi-${var.release_version}"
  function_name     = "admin-getorganizationddi"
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

module "get_organization_ddi_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "GET"
  lambda_function_invoke_arn   = module.get_organization_ddi.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.organizationddi_resource.id
  lambda_function_name         = module.get_organization_ddi.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = false
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "update_organization_ddi" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "updateorganizationddi-${var.release_version}"
  function_name     = "admin-updateorganizationddi"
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

module "update_organization_ddi_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "POST"
  lambda_function_invoke_arn   = module.update_organization_ddi.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.organizationddi_resource.id
  lambda_function_name         = module.update_organization_ddi.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = false
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "create_organization_ddi" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "createorganizationddi-${var.release_version}"
  function_name     = "admin-createorganizationddi"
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

module "create_organization_ddi_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "PUT"
  lambda_function_invoke_arn   = module.create_organization_ddi.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.organizationddi_resource.id
  lambda_function_name         = module.create_organization_ddi.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = false
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "delete_organization_email" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "deleteorganizationemail-${var.release_version}"
  function_name     = "admin-deleteorganizationemail"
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

module "delete_organization_email_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "DELETE"
  lambda_function_invoke_arn   = module.delete_organization_email.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.organizationemail_resource.id
  lambda_function_name         = module.delete_organization_email.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "get_organization_email" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getorganizationemail-${var.release_version}"
  function_name     = "admin-getorganizationemail"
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

module "get_organization_email_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "GET"
  lambda_function_invoke_arn   = module.get_organization_email.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.organizationemail_resource.id
  lambda_function_name         = module.get_organization_email.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = false
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "update_organization_email" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "updateorganizationemail-${var.release_version}"
  function_name     = "admin-updateorganizationemail"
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

module "update_organization_email_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "POST"
  lambda_function_invoke_arn   = module.update_organization_email.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.organizationemail_resource.id
  lambda_function_name         = module.update_organization_email.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = false
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "create_organization_email" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "createorganizationemail-${var.release_version}"
  function_name     = "admin-createorganizationemail"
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

module "create_organization_email_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "PUT"
  lambda_function_invoke_arn   = module.create_organization_email.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.organizationemail_resource.id
  lambda_function_name         = module.create_organization_email.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = false
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "delete_organization_facebook" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "deleteorganizationfacebook-${var.release_version}"
  function_name     = "admin-deleteorganizationfacebook"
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

module "delete_organization_facebook_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "DELETE"
  lambda_function_invoke_arn   = module.delete_organization_facebook.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.organizationfacebook_resource.id
  lambda_function_name         = module.delete_organization_facebook.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "get_organization_facebook" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getorganizationfacebook-${var.release_version}"
  function_name     = "admin-getorganizationfacebook"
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

module "get_organization_facebook_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "GET"
  lambda_function_invoke_arn   = module.get_organization_facebook.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.organizationfacebook_resource.id
  lambda_function_name         = module.get_organization_facebook.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = false
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "update_organization_facebook" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "updateorganizationfacebook-${var.release_version}"
  function_name     = "admin-updateorganizationfacebook"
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

module "update_organization_facebook_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "POST"
  lambda_function_invoke_arn   = module.update_organization_facebook.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.organizationfacebook_resource.id
  lambda_function_name         = module.update_organization_facebook.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = false
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "create_organization_facebook" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "createorganizationfacebook-${var.release_version}"
  function_name     = "admin-createorganizationfacebook"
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

module "create_organization_facebook_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "PUT"
  lambda_function_invoke_arn   = module.create_organization_facebook.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.organizationfacebook_resource.id
  lambda_function_name         = module.create_organization_facebook.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = false
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "delete_organization_whatsapp" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "deleteorganizationwhatsapp-${var.release_version}"
  function_name     = "admin-deleteorganizationwhatsapp"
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

module "delete_organization_whatsapp_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "DELETE"
  lambda_function_invoke_arn   = module.delete_organization_whatsapp.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.organizationwhatsapp_resource.id
  lambda_function_name         = module.delete_organization_whatsapp.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "get_organization_whatsapp" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getorganizationwhatsapp-${var.release_version}"
  function_name     = "admin-getorganizationwhatsapp"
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

module "get_organization_whatsapp_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "GET"
  lambda_function_invoke_arn   = module.get_organization_whatsapp.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.organizationwhatsapp_resource.id
  lambda_function_name         = module.get_organization_whatsapp.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = false
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "update_organization_whatsapp" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "updateorganizationwhatsapp-${var.release_version}"
  function_name     = "admin-updateorganizationwhatsapp"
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

module "update_organization_whatsapp_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "POST"
  lambda_function_invoke_arn   = module.update_organization_whatsapp.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.organizationwhatsapp_resource.id
  lambda_function_name         = module.update_organization_whatsapp.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = false
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "create_organization_whatsapp" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "createorganizationwhatsapp-${var.release_version}"
  function_name     = "admin-createorganizationwhatsapp"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    cacheURL             = var.elasticache_endpoint
    registerAPIKeyLambda = "${var.org}-${var.account}-${var.env}-thirdparty-registerWhatsappAPIKey-001"
    queueUrl = "https://sqs.${data.aws_region.current.name}.amazonaws.com/${data.aws_caller_identity.current.account_id}/${var.admin_audit_logs_sqs_name}"
  }
}

module "create_organization_whatsapp_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "PUT"
  lambda_function_invoke_arn   = module.create_organization_whatsapp.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.organizationwhatsapp_resource.id
  lambda_function_name         = module.create_organization_whatsapp.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = false
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "create_phone_book" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "createphonebook-${var.release_version}"
  function_name     = "admin-createphonebook"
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

module "create_phone_book_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "PUT"
  lambda_function_invoke_arn   = module.create_phone_book.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.createphonebook_resource.id
  lambda_function_name         = module.create_phone_book.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "get_agent_directory" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getagentdirectory-${var.release_version}"
  function_name     = "admin-getagentdirectory"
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

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "GET"
  lambda_function_invoke_arn   = module.get_agent_directory.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.getagentdirectory_resource.id
  lambda_function_name         = module.get_agent_directory.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "update_phone_book" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "updatephonebook-${var.release_version}"
  function_name     = "admin-updatephonebook"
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

module "update_phone_book_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "POST"
  lambda_function_invoke_arn   = module.update_phone_book.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.updatephonebook_resource.id
  lambda_function_name         = module.update_phone_book.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "delete_phone_book" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "deletephonebook-${var.release_version}"
  function_name     = "admin-deletephonebook"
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

module "delete_phone_book_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "POST"
  lambda_function_invoke_arn   = module.delete_phone_book.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.deletephonebook_resource.id
  lambda_function_name         = module.delete_phone_book.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "delete_category_template" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "deletecategorytemplate-${var.release_version}"
  function_name     = "admin-deletecategorytemplate"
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

module "delete_category_template_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "DELETE"
  lambda_function_invoke_arn = module.delete_category_template.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.templatecategory_resource.id
  lambda_function_name       = module.delete_category_template.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "get_category_template" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getcategorytemplate-${var.release_version}"
  function_name     = "admin-getcategorytemplate"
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

module "get_category_template_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_category_template.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.templatecategory_resource.id
  lambda_function_name       = module.get_category_template.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = false
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "update_category_template" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "updatecategorytemplate-${var.release_version}"
  function_name     = "admin-updatecategorytemplate"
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

module "update_category_template_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "PUT"
  lambda_function_invoke_arn = module.update_category_template.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.templatecategory_resource.id
  lambda_function_name       = module.update_category_template.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = false
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "create_category_template" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "createcategorytemplate-${var.release_version}"
  function_name     = "admin-createcategorytemplate"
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

module "create_category_template_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.create_category_template.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.templatecategory_resource.id
  lambda_function_name       = module.create_category_template.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = false
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "validate_customer_id" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "validatecustomerid-${var.release_version}"
  function_name     = "admin-validatecustomerid"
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

module "validate_customer_id_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "GET"
  lambda_function_invoke_arn   = module.validate_customer_id.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.validatecustomerid_resource.id
  lambda_function_name         = module.validate_customer_id.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
}

module "create_category" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "createcategory-${var.release_version}"
  function_name     = "admin-createcategory"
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

module "create_category_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "PUT"
  lambda_function_invoke_arn = module.create_category.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.createcategory_resource.id
  lambda_function_name       = module.create_category.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "create_tag" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "createtag-${var.release_version}"
  function_name     = "admin-createtag"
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

module "create_tag_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "PUT"
  lambda_function_invoke_arn   = module.create_tag.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.createtag_resource.id
  lambda_function_name         = module.create_tag.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "create_wrapup" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "createwrapup-${var.release_version}"
  function_name     = "admin-createwrapup"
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

module "create_wrapup_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "PUT"
  lambda_function_invoke_arn   = module.create_wrapup.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.createwrapup_resource.id
  lambda_function_name         = module.create_wrapup.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "delete_category" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "deletecategory-${var.release_version}"
  function_name     = "admin-deletecategory"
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

module "delete_category_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.delete_category.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.deletecategory_resource.id
  lambda_function_name       = module.delete_category.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "delete_tag" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "deletetag-${var.release_version}"
  function_name     = "admin-deletetag"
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

module "delete_tag_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "POST"
  lambda_function_invoke_arn   = module.delete_tag.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.deletetag_resource.id
  lambda_function_name         = module.delete_tag.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "delete_wrapup" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "deletewrapup-${var.release_version}"
  function_name     = "admin-deletewrapup"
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

module "delete_wrapup_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "POST"
  lambda_function_invoke_arn   = module.delete_wrapup.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.deletewrapup_resource.id
  lambda_function_name         = module.delete_wrapup.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "get_category" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getcategory-${var.release_version}"
  function_name     = "admin-getcategory"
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

module "get_category_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_category.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.getcategory_resource.id
  lambda_function_name       = module.get_category.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "get_tag" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "gettag-${var.release_version}"
  function_name     = "admin-gettag"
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

module "get_tag_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "GET"
  lambda_function_invoke_arn   = module.get_tag.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.gettag_resource.id
  lambda_function_name         = module.get_tag.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "get_wrapup" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getwrapup-${var.release_version}"
  function_name     = "admin-getwrapup"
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

module "get_wrapup_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "GET"
  lambda_function_invoke_arn   = module.get_wrapup.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.getwrapup_resource.id
  lambda_function_name         = module.get_wrapup.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "update_category" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "updatecategory-${var.release_version}"
  function_name     = "admin-updatecategory"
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

module "update_category_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.update_category.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.updatecategory_resource.id
  lambda_function_name       = module.update_category.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "update_category_codes" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "updatecategorycodes-${var.release_version}"
  function_name     = "admin-updatecategorycodes"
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

module "update_category_codes_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "POST"
  lambda_function_invoke_arn   = module.update_category_codes.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.updatecategorycodes_resource.id
  lambda_function_name         = module.update_category_codes.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "update_tag" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "updatetag-${var.release_version}"
  function_name     = "admin-updatetag"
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

module "update_tag_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "POST"
  lambda_function_invoke_arn   = module.update_tag.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.updatetag_resource.id
  lambda_function_name         = module.update_tag.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}
module "update_wrapup" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "updatewrapup-${var.release_version}"
  function_name     = "admin-updatewrapup"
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

module "update_wrapup_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "POST"
  lambda_function_invoke_arn   = module.update_wrapup.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.updatewrapup_resource.id
  lambda_function_name         = module.update_wrapup.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "request_forgot_password" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "requestforgotpassword-${var.release_version}"
  function_name     = "admin-requestforgotpassword"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    cacheURL       = var.elasticache_endpoint
    cognito_region = data.aws_region.current.name
    myCustRole     = aws_iam_role.cognito_cross_account_role.arn
  }
}

module "request_forgot_password_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "PUT"
  lambda_function_invoke_arn   = module.request_forgot_password.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.password_resource.id
  lambda_function_name         = module.request_forgot_password.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
}

module "update_password" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "updatepassword-${var.release_version}"
  function_name     = "admin-updatepassword"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    cacheURL       = var.elasticache_endpoint
    cognito_region = data.aws_region.current.name
    myCustRole     = aws_iam_role.cognito_cross_account_role.arn
  }
}

module "update_password_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.update_password.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.password_resource.id
  lambda_function_name       = module.update_password.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = false
}

module "create_organization_sms" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "createorganizationsms-${var.release_version}"
  function_name     = "admin-createorganizationsms"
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

module "create_organization_sms_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "PUT"
  lambda_function_invoke_arn   = module.create_organization_sms.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.organizationsms_resource.id
  lambda_function_name         = module.create_organization_sms.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "update_organization_sms" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "updateorganizationsms-${var.release_version}"
  function_name     = "admin-updateorganizationsms"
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

module "update_organization_sms_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "POST"
  lambda_function_invoke_arn   = module.update_organization_sms.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.organizationsms_resource.id
  lambda_function_name         = module.update_organization_sms.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = false
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "delete_organization_sms" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "deleteorganizationsms-${var.release_version}"
  function_name     = "admin-deleteorganizationsms"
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

module "delete_organization_sms_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "DELETE"
  lambda_function_invoke_arn   = module.delete_organization_sms.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.organizationsms_resource.id
  lambda_function_name         = module.delete_organization_sms.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = false
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "get_organization_sms" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getorganizationsms-${var.release_version}"
  function_name     = "admin-getorganizationsms"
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

module "get_organization_sms_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "GET"
  lambda_function_invoke_arn   = module.get_organization_sms.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.organizationsms_resource.id
  lambda_function_name         = module.get_organization_sms.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = false
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "create_crm_fields" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "createcrmfields-${var.release_version}"
  function_name     = "admin-createcrmfields"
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

module "create_crm_fields_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.create_crm_fields.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.crmfields_resource.id
  lambda_function_name       = module.create_crm_fields.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "get_crm_fields" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getcrmfields-${var.release_version}"
  function_name     = "admin-getcrmfields"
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

module "get_crm_fields_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_crm_fields.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.crmfields_resource.id
  lambda_function_name       = module.get_crm_fields.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = false
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "update_crm_fields" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "updatecrmfields-${var.release_version}"
  function_name     = "admin-updatecrmfields"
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

module "update_crm_fields_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "PUT"
  lambda_function_invoke_arn = module.update_crm_fields.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.crmfields_resource.id
  lambda_function_name       = module.update_crm_fields.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = false
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "get_audit_logs" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getauditlogs-${var.release_version}"
  function_name     = "admin-getauditlogs"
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

module "get_audit_logs_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.get_audit_logs.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.getauditlogs_resource.id
  lambda_function_name       = module.get_audit_logs.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}


module "save_audit_logs" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "saveauditlogs-${var.release_version}"
  function_name     = "admin-saveauditlogs"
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

resource "aws_lambda_event_source_mapping" "save_audit_logs_sqs" {
  event_source_arn = "arn:aws:sqs:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:${var.admin_audit_logs_sqs_name}"
  enabled          = true
  function_name    = module.save_audit_logs.lambda_function_arn
  batch_size       = 1
  scaling_config {
    maximum_concurrency = 3
  }
  depends_on = [module.save_audit_logs]
}

module "save_audit_logs_api_gateway" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "POST"
  lambda_function_invoke_arn   = "arn:aws:apigateway:${data.aws_region.current.name}:sqs:path//${data.aws_caller_identity.current.account_id}/${var.admin_audit_logs_sqs_name}"
  resource_id                  = aws_api_gateway_resource.save_auditlogs_resource.id
  lambda_function_name         = ""
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  credentials                  = true
  api_gateway_integration_type = "AWS"
  add_request_parameters       = true
  request_parameters = {
    "integration.request.header.Content-Type" = "'application/x-www-form-urlencoded'"
  }
  api_gateway_role_arn  = var.api_gateway_sqs_role_arn
  create_options_method = true
}

module "get_crm_data" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getcrmdata-${var.release_version}"
  function_name     = "admin-getcrmdata"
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

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_crm_data.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.crm_data_subresource.id
  lambda_function_name       = module.get_crm_data.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "update_crm_data" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "updatecrmdata-${var.release_version}"
  function_name     = "admin-updatecrmdata"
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

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "PUT"
  lambda_function_invoke_arn = module.update_crm_data.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.crm_data_subresource.id
  lambda_function_name       = module.update_crm_data.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = false
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "auto_logout_system" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "autologoutsystem-${var.release_version}"
  function_name     = "admin-autologoutsystem"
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

module "auto_logout_system_trigger" {
  source = "../../modules/event_bridge"

  env                  = var.env
  org                  = var.org
  account              = var.account
  event_name           = "autologoutsystem"
  schedule_expression  = "rate(5 minutes)"
  lambda_function_arn  = module.auto_logout_system.lambda_function_arn
  lambda_function_name = module.auto_logout_system.lambda_function_name
  depends_on           = [module.auto_logout_system]
}

module "create_dashboard_design" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "createdashboarddesign-${var.release_version}"
  function_name     = "admin-createdashboarddesign"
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

module "create_dashboard_design_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.create_dashboard_design.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.admin_dashboard_subresource.id
  lambda_function_name       = module.create_dashboard_design.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "get_dashboard_design_data" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getdashboarddesigndata-${var.release_version}"
  function_name     = "admin-getdashboarddata"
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

module "get_dashboard_design_data_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_dashboard_design_data.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.admin_dashboardId_subresource.id
  lambda_function_name       = module.get_dashboard_design_data.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "get_routing_profile" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getroutingprofile-${var.release_version}"
  function_name     = "admin-getroutingprofile"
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

module "get_routing_profile_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_routing_profile.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.admin_routingprofile_subresource.id
  lambda_function_name       = module.get_routing_profile.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "get_dashboard_list" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getdashboardlist-${var.release_version}"
  function_name     = "admin-getdashboardlist"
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

module "get_dashboard_list_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_dashboard_list.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.admin_userrole_subresource.id
  lambda_function_name       = module.get_dashboard_list.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}


module "update_dashboard_design" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "updatedashboarddesign-${var.release_version}"
  function_name     = "admin-updatedashboarddesign"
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

module "update_dashboard_design_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "PUT"
  lambda_function_invoke_arn = module.update_dashboard_design.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.admin_dashboard_subresource.id
  lambda_function_name       = module.update_dashboard_design.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = false
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "delete_dashboard_design" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "deletedashboarddesign-${var.release_version}"
  function_name     = "admin-deletedashboarddesign"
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

module "delete_dashboard_design_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "DELETE"
  lambda_function_invoke_arn = module.delete_dashboard_design.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.dashboarddelete_createdBy_subresource.id
  lambda_function_name       = module.delete_dashboard_design.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "create_workflow_action" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "createworkflowaction-${var.release_version}"
  function_name     = "admin-createWorkflowAction"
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

module "create_workflow_action_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.create_workflow_action.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.workflowaction_resource.id
  lambda_function_name       = module.create_workflow_action.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "get_all_actions" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getallactions-${var.release_version}"
  function_name     = "admin-getallactions"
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

module "get_all_actions_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_all_actions.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.workflowaction_resource.id
  lambda_function_name       = module.get_all_actions.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = false
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "updatework_flow_action" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "updateworkflowaction-${var.release_version}"
  function_name     = "admin-updateworkflowaction"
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

module "updatework_flow_action_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "PUT"
  lambda_function_invoke_arn = module.updatework_flow_action.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.workflowaction_resource.id
  lambda_function_name       = module.updatework_flow_action.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = false
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "get_workflow_action" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getworkflowaction-${var.release_version}"
  function_name     = "admin-getworkflowaction"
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

module "get_workflow_action_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_workflow_action.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.workflowaction_id_resource.id
  lambda_function_name       = module.get_workflow_action.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "delete_workflow_action" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "deleteworkflowaction-${var.release_version}"
  function_name     = "admin-deleteworkflowaction"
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

module "delete_workflow_action_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "DELETE"
  lambda_function_invoke_arn = module.delete_workflow_action.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.workflowaction_resource.id
  lambda_function_name       = module.delete_workflow_action.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = false
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "create_workflow" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "createworkflow-${var.release_version}"
  function_name     = "admin-createworkflow"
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

module "create_workflow_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.create_workflow.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.workflow_resource.id
  lambda_function_name       = module.create_workflow.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "edit_workflow" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "editworkflow-${var.release_version}"
  function_name     = "admin-editworkflow"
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

module "edit_workflow_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "PUT"
  lambda_function_invoke_arn = module.edit_workflow.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.workflow_id_resource.id
  lambda_function_name       = module.edit_workflow.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "get_all_workflows" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getallworkflows-${var.release_version}"
  function_name     = "admin-getallworkflows"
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

module "get_all_workflows_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_all_workflows.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.workflow_resource.id
  lambda_function_name       = module.get_all_workflows.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = false
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "get_workflow_by_id" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getworkflowbyid-${var.release_version}"
  function_name     = "admin-getworkflowbyid"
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

module "get_workflow_by_id_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_workflow_by_id.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.workflow_id_resource.id
  lambda_function_name       = module.get_workflow_by_id.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = false
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "delete_workflow" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "deleteworkflow-${var.release_version}"
  function_name     = "admin-deleteworkflow"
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

module "delete_workflow_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "DELETE"
  lambda_function_invoke_arn = module.delete_workflow.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.workflow_id_resource.id
  lambda_function_name       = module.delete_workflow.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = false
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "workflow_associated_with_queue" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "workflowassociatedwithqueue-${var.release_version}"
  function_name     = "admin-workflowassociatqueue"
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

module "workflow_associated_with_queue_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.workflow_associated_with_queue.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.workflow_id_queue_id_resource.id
  lambda_function_name       = module.workflow_associated_with_queue.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "get_queues_with_associated_workflow" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getqueueswithassociatedworkflow-${var.release_version}"
  function_name     = "admin-getqueuesworkflow"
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

module "get_queues_with_associated_workflow_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_queues_with_associated_workflow.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.workflow_queues_resource.id
  lambda_function_name       = module.get_queues_with_associated_workflow.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "un_associate_workflow" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "unassignworkflow-${var.release_version}"
  function_name     = "admin-unassociateworkflow"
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

module "un_associate_workflow_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "DELETE"
  lambda_function_invoke_arn = module.un_associate_workflow.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.workflow_id_queue_id_resource.id
  lambda_function_name       = module.un_associate_workflow.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = false
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "create_login_logout_event" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "createloginlogoutevent-${var.release_version}"
  function_name     = "admin-createloginlogoutevent"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account

  env_vars = {
    cacheURL = var.elasticache_endpoint
    sqsURL   = var.login_logout_sqs_url #module.aws_ssm_parameter.LOGIN_LOGOUT_SQS_URL
    snsARN   = var.login_logout_sns_arn #module.aws_ssm_parameter.LOGIN_LOGOUT_SNS_ARN
  }
}

module "create_login_logout_event_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.create_login_logout_event.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.loginLogout_resource.id
  lambda_function_name       = module.create_login_logout_event.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "add_favourite_filterinto_ie" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "addfavouritefilterintoie-${var.release_version}"
  function_name     = "admin-addfavouritefilterie"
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

module "add_favourite_filterinto_ie_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "POST"
  lambda_function_invoke_arn   = module.add_favourite_filterinto_ie.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.interactionexplorer_addfavouritefilter_resource.id
  lambda_function_name         = module.add_favourite_filterinto_ie.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "get_favourite_filterinto_ie" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getfavouritefilterintoie-${var.release_version}"
  function_name     = "admin-getfavouritefilterie"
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

module "get_favourite_filterinto_ie_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_favourite_filterinto_ie.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.interactionexplorer_getfavouritefilter_resource.id
  lambda_function_name       = module.get_favourite_filterinto_ie.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "get_presigned_url" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getpresignedurl-${var.release_version}"
  function_name     = "admin-getpresignedurl"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account

  env_vars = {
    cacheURL    = var.elasticache_endpoint
    EmailBucket = var.email_bucket_name
  }
}

module "get_presigned_url_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_presigned_url.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.interactionexplorer_getpresignedurl_resource.id
  lambda_function_name       = module.get_presigned_url.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id

}

module "get_presigned_url_ie" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getpresignedurlie-${var.release_version}"
  function_name     = "admin-getpresignedurlie"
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

module "get_presigned_url_ie_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_presigned_url_ie.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.interactionexplorer_presignedurl_resource.id
  lambda_function_name       = module.get_presigned_url_ie.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "get_post_contact_sentiment_ie" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getpostcontactsentimentie-${var.release_version}"
  function_name     = "admin-getposcontacsentimentie"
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

module "get_post_contact_sentiment_ie_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_post_contact_sentiment_ie.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.interactionexplorer_getpostcontactsentimentie_resource.id
  lambda_function_name       = module.get_post_contact_sentiment_ie.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "get_metadata_ie" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getmetadataie-${var.release_version}"
  function_name     = "admin-getmetadataie"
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

module "get_metadata_ie_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_metadata_ie.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.interactionexplorer_metadata_resource.id
  lambda_function_name       = module.get_metadata_ie.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "delete_favourite_filter_from_ie" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "deletefavouritefilterfromie-${var.release_version}"
  function_name     = "admin-deletefavouritefilterie"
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

module "delete_favourite_filter_from_ie_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.delete_favourite_filter_from_ie.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.interactionexplorer_deletefavourite_resource.id
  lambda_function_name       = module.delete_favourite_filter_from_ie.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "interaction_explorer" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "interactionexplorer-${var.release_version}"
  function_name     = "admin-interactionexplorer"
  lambda_role_arn   = var.lambda_role_arn
  lambda_timeout    = 30
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }

}

module "interaction_explorer_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.interaction_explorer.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.interactionexplorer_resource.id
  lambda_function_name       = module.interaction_explorer.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "download_transcript" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "downloadtranscript-${var.release_version}"
  function_name     = "admin-downloadtranscript"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    cacheURL = var.elasticache_endpoint
    queueUrl  = "https://sqs.${data.aws_region.current.name}.amazonaws.com/${data.aws_caller_identity.current.account_id}/${var.admin_audit_logs_sqs_name}"
  }
}

module "download_transcript_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.download_transcript.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.download_transcript_subresource.id
  lambda_function_name       = module.download_transcript.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "get_agents_info" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getagentsinfo-${var.release_version}"
  function_name     = "admin-getagentsinfo"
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

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_agents_info.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.getallagents_resource.id
  lambda_function_name       = module.get_agents_info.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "getwrapupand_tags" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getwrapupandtags-${var.release_version}"
  function_name     = "admin-getwrapupandtags"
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

module "getwrapupand_tags_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "GET"
  lambda_function_invoke_arn   = module.getwrapupand_tags.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.getwrapupandtags_resource.id
  lambda_function_name         = module.getwrapupand_tags.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "get_email_thread_function" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getemailthreadfunction-${var.release_version}"
  function_name     = "admin-getemailthread"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account

  env_vars = {
    cacheURL    = var.elasticache_endpoint
    EmailBucket = var.email_bucket_name
  }

}

module "get_email_thread_function_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_email_thread_function.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.email_transcript_resource.id
  lambda_function_name       = module.get_email_thread_function.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}


module "delete_call_recordings" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "deletecallrecordings-${var.release_version}"
  function_name     = "admin-deletecallrecordings"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  lambda_timeout    = 30
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    cacheURL = var.elasticache_endpoint
    queueUrl = "https://sqs.${data.aws_region.current.name}.amazonaws.com/${data.aws_caller_identity.current.account_id}/${var.admin_audit_logs_sqs_name}"
  }

}

module "delete_call_recordings_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "DELETE"
  lambda_function_invoke_arn = module.delete_call_recordings.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.interactionexplorer_resource.id
  lambda_function_name       = module.delete_call_recordings.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = false
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "update_contact_wrapup_and_tags" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "updatecontactwrapupandtags-${var.release_version}"
  function_name     = "admin-updateWrapupAndTags"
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

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "POST"
  lambda_function_invoke_arn   = module.update_contact_wrapup_and_tags.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.updatecontactwrapupandtags_resource.id
  lambda_function_name         = module.update_contact_wrapup_and_tags.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "update_dashboard_data" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "updatedashboarddata-${var.release_version}"
  function_name     = "admin-updatedashboarddata"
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

module "update_dashboard_data_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "PUT"
  lambda_function_invoke_arn = module.update_dashboard_data.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.dashboardtabs_resource.id
  lambda_function_name       = module.update_dashboard_data.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "get_all_dashboard_data" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getalldashboarddata-${var.release_version}"
  function_name     = "admin-getalldashboarddata"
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

module "get_all_dashboard_data_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_all_dashboard_data.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.dashboardtabs_resource.id
  lambda_function_name       = module.get_all_dashboard_data.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = false
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "save_dashboard_data" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "savedashboarddata-${var.release_version}"
  function_name     = "admin-savedashboarddata"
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

module "save_dashboard_data_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.save_dashboard_data.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.dashboardtabs_resource.id
  lambda_function_name       = module.save_dashboard_data.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = false
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "delete_dashboard_data" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "deletedashboarddata-${var.release_version}"
  function_name     = "admin-deletedashboarddata"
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

module "delete_dashboard_data_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "DELETE"
  lambda_function_invoke_arn = module.delete_dashboard_data.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.dashboardtabs_resource.id
  lambda_function_name       = module.delete_dashboard_data.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = false
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "get_all_queues" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getallqueues-${var.release_version}"
  function_name     = "admin-getallqueues"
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

module "get_all_queues_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_all_queues.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.interactionexplorer_queues_resource.id
  lambda_function_name       = module.get_all_queues.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "delete_contact_wrapup_tag" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "deletecontactwrapuptag-${var.release_version}"
  function_name     = "admin-deletecontactwrapuptag"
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

module "delete_contact_wrapup_tag_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "DELETE"
  lambda_function_invoke_arn = module.delete_contact_wrapup_tag.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.interactionexplorer_wrapupsandtags_resource.id
  lambda_function_name       = module.delete_contact_wrapup_tag.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = false
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "insert_contact_wrapup_tag" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "insertcontactwrapuptag-${var.release_version}"
  function_name     = "admin-insertcontactwrapuptag"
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

module "insert_contact_wrapup_tag_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.insert_contact_wrapup_tag.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.interactionexplorer_wrapupsandtags_resource.id
  lambda_function_name       = module.insert_contact_wrapup_tag.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "get_agent_call_summary_report" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "getagentcallsummaryreport-${var.release_version}"
  function_name     = "reporting-AgentCallSummaryReport"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "get_agent_call_summary_report_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "POST"
  lambda_function_invoke_arn   = module.get_agent_call_summary_report.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.agentcallsummaryreport_resource.id
  lambda_function_name         = module.get_agent_call_summary_report.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "agent_consumption_detail" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "agentconsumptiondetail-${var.release_version}"
  function_name     = "reporting-agentConsumptionDetail"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "agent_consumption_detail_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.agent_consumption_detail.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.agentconsumptiondetail_resource.id
  lambda_function_name       = module.agent_consumption_detail.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "get_agent_detail_report" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "getagentdetailreport-${var.release_version}"
  function_name     = "reporting-agentdetailreport"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL            = var.elasticache_endpoint
    DownloadAgentDetail = module.download_agent_detail_report.lambda_function_name
  }
  depends_on = [module.download_agent_detail_report]
}

module "get_agent_detail_report_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.get_agent_detail_report.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.agentdetailreport_resource.id
  lambda_function_name       = module.get_agent_detail_report.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "get_agent_state_detail_report" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "getagentstatedetailreport-${var.release_version}"
  function_name     = "reporting-agentstatedetailreport"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL                 = var.elasticache_endpoint
    DownloadAgentStateDetail = module.download_agent_state_detail_report.lambda_function_name
  }

  depends_on = [module.download_agent_state_detail_report]

}

module "get_agent_state_detail_report_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.get_agent_state_detail_report.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.agentstatedetailreport_resource.id
  lambda_function_name       = module.get_agent_state_detail_report.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "get_crm_report" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "getcrmreport-${var.release_version}"
  function_name     = "reporting-getcrmreport"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "get_crm_report_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "POST"
  lambda_function_invoke_arn   = module.get_crm_report.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.crmreport_resource.id
  lambda_function_name         = module.get_crm_report.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "first_call_resolution_report" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "firstcallresolutionreport-${var.release_version}"
  function_name     = "reporting-fcr"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "first_call_resolution_report_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "POST"
  lambda_function_invoke_arn   = module.first_call_resolution_report.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.firstcallresolutionreport_resource.id
  lambda_function_name         = module.first_call_resolution_report.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "email_report_queuewise" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "emailreportqueuewise-${var.release_version}"
  function_name     = "reporting-emailreportqueuewise"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "email_report_queuewise_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.email_report_queuewise.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.email_report_queuewise_resource.id
  lambda_function_name       = module.email_report_queuewise.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "agent_efficiency_report_email" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "agentefficiencyreportemail-${var.release_version}"
  function_name     = "reporting-agntefficincyrepotemail"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "agent_efficiency_report_email_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.agent_efficiency_report_email.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.agent_efficiency_report_email_resource.id
  lambda_function_name       = module.agent_efficiency_report_email.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "agent_efficiency_report" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "agentefficiencyreport-${var.release_version}"
  function_name     = "reporting-agentefficiencyreport"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "agent_efficiency_report_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.agent_efficiency_report.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.agent_efficiency_report_resource.id
  lambda_function_name       = module.agent_efficiency_report.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "agent_productivity_report" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "agentproductivityreport-${var.release_version}"
  function_name     = "reporting-agentproductivityreport"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "agent_productivity_report_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.agent_productivity_report.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.agent_productivity_report_resource.id
  lambda_function_name       = module.agent_productivity_report.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "get_reporting_filters" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "getreportingfilters-${var.release_version}"
  function_name     = "reporting-getreportingfilters"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "get_reporting_filters_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "POST"
  lambda_function_invoke_arn   = module.get_reporting_filters.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.getreportingfilters_resource.id
  lambda_function_name         = module.get_reporting_filters.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "get_contact_wrapups" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "getcontactwrapups-${var.release_version}"
  function_name     = "reporting-getcontactwrapups"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "get_contact_wrapups_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "POST"
  lambda_function_invoke_arn   = module.get_contact_wrapups.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.getcontactwrapups_resource.id
  lambda_function_name         = module.get_contact_wrapups.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "contact_detail_report" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "contactdetailreport-${var.release_version}"
  function_name     = "reporting-contactdetailreport"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL              = var.elasticache_endpoint
    DownloadContactDetail = module.download_contact_detail_report.lambda_function_name
  }

  depends_on = [module.download_contact_detail_report]
}

module "contact_detail_report_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.contact_detail_report.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.contactdetailreport_resource.id
  lambda_function_name       = module.contact_detail_report.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "get_queue_reports_with_agent_metrics" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "getqueuereportswithagentmetrics-${var.release_version}"
  function_name     = "reporting-queuereportswithagent"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "get_queue_reports_with_agent_metrics_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "POST"
  lambda_function_invoke_arn   = module.get_queue_reports_with_agent_metrics.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.queuereportswithagentmetrics_resource.id
  lambda_function_name         = module.get_queue_reports_with_agent_metrics.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "get_queue_reports_with_contact_metrics" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "getqueuereportswithcontactmetrics-${var.release_version}"
  function_name     = "reporting-queuereportswithcontact"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "get_queue_reports_with_contact_metrics_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "POST"
  lambda_function_invoke_arn   = module.get_queue_reports_with_contact_metrics.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.queuereportswithcontactmetrics_resource.id
  lambda_function_name         = module.get_queue_reports_with_contact_metrics.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "tag_comparison" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "tagcomparison-${var.release_version}"
  function_name     = "reporting-tagcomparison"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "tag_comparison_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "GET"
  lambda_function_invoke_arn   = module.tag_comparison.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.tagcomparison_resource.id
  lambda_function_name         = module.tag_comparison.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "tag_detail_report" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "tagdetailreport-${var.release_version}"
  function_name     = "reporting-tagdetailreport"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "tag_detail_report_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.tag_detail_report.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.tagdetailreport_resource.id
  lambda_function_name       = module.tag_detail_report.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "wrapup_comparison" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "wrapupcomparison-${var.release_version}"
  function_name     = "reporting-wrapupcomparison"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "wrapup_comparison_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "GET"
  lambda_function_invoke_arn   = module.wrapup_comparison.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.wrapupcomparison_resource.id
  lambda_function_name         = module.wrapup_comparison.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "wrapup_detail_report" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "wrapupdetailreport-${var.release_version}"
  function_name     = "reporting-wrapupdetailreport"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "wrapup_detail_report_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "POST"
  lambda_function_invoke_arn   = module.wrapup_detail_report.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.wrapupdetailreport_resource.id
  lambda_function_name         = module.wrapup_detail_report.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "login_logout_report" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "loginlogoutreport-${var.release_version}"
  function_name     = "reporting-loginlogoutreport"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL            = var.elasticache_endpoint
    DownloadLoginLogout = module.download_login_logout_report.lambda_function_name
  }

  depends_on = [module.download_login_logout_report]

}

module "login_logout_report_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.login_logout_report.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.loginlogoutreport_resource.id
  lambda_function_name       = module.login_logout_report.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "get_recording_deletion_report" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "getrecordingdeletionreport-${var.release_version}"
  function_name     = "reporting-recordingdeletionreport"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "get_recording_deletion_report_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "GET"
  lambda_function_invoke_arn   = module.get_recording_deletion_report.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.recordingdeletionreport_resource.id
  lambda_function_name         = module.get_recording_deletion_report.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "get_agent_feedback_report" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "getagentfeedbackreport-${var.release_version}"
  function_name     = "reporting-getagentfeedbackreport"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "get_agent_feedback_report_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "GET"
  lambda_function_invoke_arn   = module.get_agent_feedback_report.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.agentfeedbackreport_resource.id
  lambda_function_name         = module.get_agent_feedback_report.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "sla_report" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "slareport-${var.release_version}"
  function_name     = "reporting-slareport"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "sla_report_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "GET"
  lambda_function_invoke_arn   = module.sla_report.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.slareport_resource.id
  lambda_function_name         = module.sla_report.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "getabandoned_call_detail_report" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "abandonedcalldetailreport-${var.release_version}"
  function_name     = "reporting-abandonedcalldetail"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "getabandoned_call_detail_report_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "GET"
  lambda_function_invoke_arn   = module.getabandoned_call_detail_report.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.abandonedCallDetailReport_resource.id
  lambda_function_name         = module.getabandoned_call_detail_report.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "task_report" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "taskreport-${var.release_version}"
  function_name     = "reporting-taskreport"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "task_report_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.task_report.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.taskReport_resource.id
  lambda_function_name       = module.task_report.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "schedule_callback_report" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "schedulecallbackreport-${var.release_version}"
  function_name     = "reporting-scheduleCallback"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "schedule_callback_report_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.admin_apis.id
  http_method                  = "GET"
  lambda_function_invoke_arn   = module.schedule_callback_report.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.scheduleCallbackReport_resource.id
  lambda_function_name         = module.schedule_callback_report.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "outbound_calling_report" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "outboundcallingreport-${var.release_version}"
  function_name     = "reporting-outboundcallingreport"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL                      = var.elasticache_endpoint
    downloadOutboundCallingReport = module.download_outbound_calling_report.lambda_function_name
  }

  depends_on = [module.download_outbound_calling_report]
}

module "outbound_calling_report_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.outbound_calling_report.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.outboundCallingReport_resource.id
  lambda_function_name       = module.outbound_calling_report.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "get_outbound_sms_report" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "getoutboundsmsreport-${var.release_version}"
  function_name     = "reporting-getoutboundsmsreport"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "get_outbound_sms_report_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_outbound_sms_report.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.getoutboundsmsreport_resource.id
  lambda_function_name       = module.get_outbound_sms_report.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "contact_detail_summary" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "contactdetailsummary-${var.release_version}"
  function_name     = "reporting-contactdetailsummary"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "contact_detail_summary_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.contact_detail_summary.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.contactdetailsummary_subresource.id
  lambda_function_name       = module.contact_detail_summary.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "abandoned_contact_rate_report" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "abandonedcontactratereport-${var.release_version}"
  function_name     = "reporting-abandonedcontact"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "abandoned_contact_rate_report_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.abandoned_contact_rate_report.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.abandonedcontactratereport_resource.id
  lambda_function_name       = module.abandoned_contact_rate_report.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "queue_metric_summary_report" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "queuemetricsummaryreport-${var.release_version}"
  function_name     = "reporting-queuemetricsummary"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "queue_metric_summary_report_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.queue_metric_summary_report.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.queuemetricsummaryreport_resource.id
  lambda_function_name       = module.queue_metric_summary_report.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "get_contacts_by_tag_id" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "getcontactsbytagid-${var.release_version}"
  function_name     = "reporting-getcontactsbytagid"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL          = var.elasticache_endpoint
    DownloadTagDetail = module.download_tag_detail_report.lambda_function_name
  }

  depends_on = [module.download_tag_detail_report]
}

module "get_contacts_by_tag_id_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.get_contacts_by_tag_id.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.getcontactsbytagid_resource.id
  lambda_function_name       = module.get_contacts_by_tag_id.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "download_login_logout_report" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "downloadloginlogoutreport-${var.release_version}"
  function_name     = "reporting-downloadloginlogout"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL   = var.elasticache_endpoint
    DomainName = var.iq_websocket_endpoint
    stage      = var.env
    BucketName = var.email_bucket_name #var.email_bucket_name
  }

}

module "download_contact_detail_report" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "downloadcontactdetailreport-${var.release_version}"
  function_name     = "reporting-downloadContactDetail"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL   = var.elasticache_endpoint
    DomainName = var.iq_websocket_endpoint
    stage      = var.env
    BucketName = var.email_bucket_name
  }

}

module "download_agent_detail_report" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "downloadagentdetailreport-${var.release_version}"
  function_name     = "reporting-downloadagentdetail"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL   = var.elasticache_endpoint
    DomainName = var.iq_websocket_endpoint
    stage      = var.env
    BucketName = var.email_bucket_name
  }

}

module "download_tag_detail_report" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "downloadtagdetailreport-${var.release_version}"
  function_name     = "reporting-downloadtagdetail"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL   = var.elasticache_endpoint
    DomainName = var.iq_websocket_endpoint
    stage      = var.env
    BucketName = var.email_bucket_name
  }

}

module "download_agent_state_detail_report" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "downloadagentstatedetailreport-${var.release_version}"
  function_name     = "reporting-downloadagentstatedetail"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL   = var.elasticache_endpoint
    DomainName = var.iq_websocket_endpoint
    stage      = var.env
    BucketName = var.email_bucket_name
  }

}

module "download_outbound_calling_report" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "downloadoutboundcallingreport-${var.release_version}"
  function_name     = "reporting-downloadoutboundcalling"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL   = var.elasticache_endpoint
    DomainName = var.iq_websocket_endpoint
    stage      = var.env
    BucketName = var.email_bucket_name
  }

}

module "update_application_configurationsv2" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "updateapplicationconfigurationsv2-${var.release_version}"
  function_name     = "admin-updateappconfigv2"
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

module "update_application_configurationsv2_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.update_application_configurationsv2.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.updateapplicationconfigurationsv2_resource.id
  lambda_function_name       = module.update_application_configurationsv2.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "get_proifle_mappings" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getsecurityproiflemappings-${var.release_version}"
  function_name     = "admin-getprofilemapping"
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

module "get_proifle_mappings_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_proifle_mappings.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.profilemapping_resource.id
  lambda_function_name       = module.get_proifle_mappings.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "update_proifle_mappings" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "updatesecurityproiflemappings-${var.release_version}"
  function_name     = "admin-updateprofilemapping"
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

module "update_proifle_mappings_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "PUT"
  lambda_function_invoke_arn = module.update_proifle_mappings.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.profilemapping_resource.id
  lambda_function_name       = module.update_proifle_mappings.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = false
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}


module "sync_queues" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "syncqueues-${var.release_version}"
  function_name     = "admin-syncqueue"
  lambda_role_arn   = var.lambda_role_arn
  lambda_timeout    = 900
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "sync_queues_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.sync_queues.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.syncQueue_subresource.id
  lambda_function_name       = module.sync_queues.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  add_request_parameters     = true
  request_parameters = {
    "integration.request.header.X-Amz-Invocation-Type" = "'Event'"
  }
  api_gateway_integration_type = "AWS"
  authorization_type           = "COGNITO_USER_POOLS"
  authorizer_id                = aws_api_gateway_authorizer.admin-api.id
}

module "get_queue_hop" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getqueueoperationhours-${var.release_version}"
  function_name     = "admin-getqueuehop"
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

module "get_queue_hop_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_queue_hop.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.syncQueuehop_subresource.id
  lambda_function_name       = module.get_queue_hop.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "sync_connect_resources" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-syncing-apis-images"
  image_tag         = "syncconnectresources-${var.release_version}"
  function_name     = "admin-syncconnectresources"
  lambda_timeout    = 15
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  memory_size       = 256
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    cacheURL             = var.elasticache_endpoint
    sqsUrlForConnectList = "https://sqs.${data.aws_region.current.name}.amazonaws.com/${data.aws_caller_identity.current.account_id}/${var.list_connect_resources_sqs_name}"
  }
}

module "sync_connect_resources_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.sync_connect_resources.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.sync_connect_data_resource.id
  lambda_function_name       = module.sync_connect_resources.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "add_forwarded_email_address" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "addforwardedemailaddress-${var.release_version}"
  function_name     = "admin-addforwardedemailaddress"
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

module "add_forwarded_email_address_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.add_forwarded_email_address.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.forwardedemails_resource.id
  lambda_function_name       = module.add_forwarded_email_address.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "get_forwarded_email_address" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getforwardedemailaddress-${var.release_version}"
  function_name     = "admin-getforwardedemailaddress"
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

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_forwarded_email_address.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.forwardedemails_resource.id
  lambda_function_name       = module.get_forwarded_email_address.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = false
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "update_forwarded_email_address" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "updateforwardedemailaddress-${var.release_version}"
  function_name     = "admin-updateforwardedemailaddress"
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

module "update_forwarded_email_address_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "PUT"
  lambda_function_invoke_arn = module.update_forwarded_email_address.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.forwardedemails_subresource.id
  lambda_function_name       = module.update_forwarded_email_address.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "delete_forwarded_email_address" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "deleteforwardedemailaddress-${var.release_version}"
  function_name     = "admin-deleteforwardedemailaddress"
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

module "delete_forwarded_email_address_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "DELETE"
  lambda_function_invoke_arn = module.delete_forwarded_email_address.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.forwardedemails_subresource.id
  lambda_function_name       = module.delete_forwarded_email_address.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = false
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "download_email_detail_summary_report" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "downloademaildetailsummaryreport-${var.release_version}"
  function_name     = "reporting-downloadEmailDetailReport"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL   = var.elasticache_endpoint
    DomainName = var.iq_websocket_endpoint
    stage      = var.env
    BucketName = var.email_bucket_name
  }

}

module "email_detail_summary_report" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "emaildetailsummaryreport-${var.release_version}"
  function_name     = "reporting-emaildetailsummaryreport"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL                         = var.elasticache_endpoint
    downloadEmailDetailSummaryReport = module.download_email_detail_summary_report.lambda_function_name
  }

}

module "email_detail_summary_report_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.email_detail_summary_report.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.email_detail_summary_report_resource.id
  lambda_function_name       = module.email_detail_summary_report.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "email_detail_summary_report_activities" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "emaildetailsummaryreportactivities-${var.release_version}"
  function_name     = "reporting-emaildetailreportactivity"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "email_detail_summary_report_activities_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.email_detail_summary_report_activities.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.email_detail_summary_report_activities_resource.id
  lambda_function_name       = module.email_detail_summary_report_activities.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}
module "resolved_email_report" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "resolvedemailreport-${var.release_version}"
  function_name     = "reporting-resolvedemailreport"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "resolved_email_report_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.resolved_email_report.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.resolvedEmailReport_resource.id
  lambda_function_name       = module.resolved_email_report.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "unresolved_email_report" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-reporting-apis-images"
  image_tag         = "unresolvedemailreport-${var.release_version}"
  function_name     = "reporting-unresolvedemailreport"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  lambda_timeout    = 25
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "unresolved_email_report_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.unresolved_email_report.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.unresolvedEmailReport_resource.id
  lambda_function_name       = module.unresolved_email_report.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "create_social_media_config" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "createsocialmediaconfig-${var.release_version}"
  function_name     = "admin-createsocialmediaconfig"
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

module "create_social_media_config_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.create_social_media_config.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.social_media_config_subresource.id
  lambda_function_name       = module.create_social_media_config.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "update_social_media_config" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "updatesocialmediaconfig-${var.release_version}"
  function_name     = "admin-updatesocialmediaconfig"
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

module "update_social_media_config_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "PUT"
  lambda_function_invoke_arn = module.update_social_media_config.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.social_media_channelId_config_resource.id
  lambda_function_name       = module.update_social_media_config.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "get_all_social_media_configs" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getallsocialmediaconfigs-${var.release_version}"
  function_name     = "admin-getallsocialmediaconfigs"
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

module "get_all_social_media_configs_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_all_social_media_configs.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.social_media_config_subresource.id
  lambda_function_name       = module.get_all_social_media_configs.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = false
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "delete_social_media_config" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "deletesocialmediaconfig-${var.release_version}"
  function_name     = "admin-deletesocialmediaconfig"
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

module "delete_social_media_config_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "DELETE"
  lambda_function_invoke_arn = module.delete_social_media_config.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.social_media_channelId_config_resource.id
  lambda_function_name       = module.delete_social_media_config.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = false
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}
module "get_routingprofile" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getroutingprofiles-${var.release_version}"
  function_name     = "admin-getroutingprofiles"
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

module "get_routingprofile_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_routingprofile.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.routingprofle_resource.id
  lambda_function_name       = module.get_routingprofile.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}
module "get_twitter_transcript" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "gettwittertranscript-${var.release_version}"
  function_name     = "admin-gettwittertranscript"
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

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_twitter_transcript.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.twitter_transcript_resource.id
  lambda_function_name       = module.get_twitter_transcript.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "get_screen_recording_url_ie" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getscreenrecordingurlie-${var.release_version}"
  function_name     = "admin-getscreenrecordingurlie"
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

module "get_screen_recording_url_ie_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_screen_recording_url_ie.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.get_screen_recording_url_ie_resource.id
  lambda_function_name       = module.get_screen_recording_url_ie.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

# Manual Syncing APIs and Lambdas

module "get_resources_sync_status" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-syncing-apis-images"
  image_tag         = "getresourcessyncstatus-${var.release_version}"
  function_name     = "admin-getresourcessyncstatus"
  lambda_timeout    = 15
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  memory_size       = 256
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "get_resources_sync_status_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.get_resources_sync_status.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.get_resources_sync_status_resource.id
  lambda_function_name       = module.get_resources_sync_status.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "list_connect_resources" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-syncing-apis-images"
  image_tag         = "syncingapis-list-${var.release_version}"
  function_name     = "admin-listconnectresources"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  memory_size       = 256
  lambda_timeout    = 900
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account

  env_vars = {
    cacheURL                    = var.elasticache_endpoint
    hierarchySyncSqsUrl         = "https://sqs.${data.aws_region.current.name}.amazonaws.com/${data.aws_caller_identity.current.account_id}/${var.describe_and_save_agent_hierarchy_group_sqs_name}"
    hoursOfOperationsSyncSqsUrl = "https://sqs.${data.aws_region.current.name}.amazonaws.com/${data.aws_caller_identity.current.account_id}/${var.describe_and_save_hours_of_operation_sqs_name}"
    queueSyncSqsUrl             = "https://sqs.${data.aws_region.current.name}.amazonaws.com/${data.aws_caller_identity.current.account_id}/${var.describe_and_save_queue_sqs_name}"
    userSyncSqsUrl              = "https://sqs.${data.aws_region.current.name}.amazonaws.com/${data.aws_caller_identity.current.account_id}/${var.describe_and_saveuser_sqs_name}"
    routingProfileSyncSqsUrl    = "https://sqs.${data.aws_region.current.name}.amazonaws.com/${data.aws_caller_identity.current.account_id}/${var.describe_and_save_routing_profile_sqs_name}"
    quickConnectSyncSqsUrl      = "https://sqs.${data.aws_region.current.name}.amazonaws.com/${data.aws_caller_identity.current.account_id}/${var.quick_connect_sync_sqs_url_name}"
  }
}

resource "aws_lambda_event_source_mapping" "listconnectresources_sqs" {
  event_source_arn = "arn:aws:sqs:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:${var.list_connect_resources_sqs_name}"
  enabled          = true
  function_name    = module.list_connect_resources.lambda_function_arn
  batch_size       = 10
  depends_on       = [module.list_connect_resources]
}

module "describe_and_save_agent_hierarchy_group" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-syncing-apis-images"
  image_tag         = "describeandsaveagenthierarchygroup-${var.release_version}"
  function_name     = "admin-describeandsaveagenthierarchy"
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


resource "aws_lambda_event_source_mapping" "describe_and_save_agent_hierarchy_group_sqs" {
  event_source_arn = "arn:aws:sqs:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:${var.describe_and_save_agent_hierarchy_group_sqs_name}"
  enabled          = true
  function_name    = module.describe_and_save_agent_hierarchy_group.lambda_function_arn
  batch_size       = 1
  scaling_config {
    maximum_concurrency = 5
  }
  depends_on = [module.describe_and_save_agent_hierarchy_group]
}

module "describe_and_save_quick_connect" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-syncing-apis-images"
  image_tag         = "describeandsavequickconnect-${var.release_version}"
  function_name     = "admin-describeandsavequickconnect"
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


resource "aws_lambda_event_source_mapping" "describe_and_save_quick_connect_sqs" {
  event_source_arn = "arn:aws:sqs:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:${var.quick_connect_sync_sqs_url_name}"
  enabled          = true
  function_name    = module.describe_and_save_quick_connect.lambda_function_arn
  batch_size       = 1
  scaling_config {
    maximum_concurrency = 5
  }
  depends_on = [module.describe_and_save_quick_connect]
}

module "describe_and_save_hours_of_operation" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-syncing-apis-images"
  image_tag         = "describeandsavehoursofoperation-${var.release_version}"
  function_name     = "admin-describeandsavehop"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  memory_size       = 256
  org               = var.org
  account           = var.account
  lambda_timeout    = 30
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

resource "aws_lambda_event_source_mapping" "describe_and_save_hours_of_operation_sqs" {
  event_source_arn = "arn:aws:sqs:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:${var.describe_and_save_hours_of_operation_sqs_name}"
  enabled          = true
  function_name    = module.describe_and_save_hours_of_operation.lambda_function_arn
  batch_size       = 1
  scaling_config {
    maximum_concurrency = 5
  }
  depends_on = [module.describe_and_save_hours_of_operation]
}

module "describe_and_save_queue" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-syncing-apis-images"
  image_tag         = "describeandsavequeue-${var.release_version}"
  function_name     = "admin-describeandsavequeue"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  memory_size       = 256
  org               = var.org
  account           = var.account
  lambda_timeout    = 30
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

resource "aws_lambda_event_source_mapping" "describe_and_save_queue_sqs" {
  event_source_arn = "arn:aws:sqs:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:${var.describe_and_save_queue_sqs_name}"
  enabled          = true
  function_name    = module.describe_and_save_queue.lambda_function_arn
  batch_size       = 1
  scaling_config {
    maximum_concurrency = 5
  }
  depends_on = [module.describe_and_save_queue]
}

module "describe_and_saveuser" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-syncing-apis-images"
  image_tag         = "describeandsaveuser-${var.release_version}"
  function_name     = "admin-describeandsaveuser"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  memory_size       = 256
  lambda_timeout    = 30
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

resource "aws_lambda_event_source_mapping" "describe_and_saveuser_sqs" {
  event_source_arn = "arn:aws:sqs:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:${var.describe_and_saveuser_sqs_name}"
  enabled          = true
  function_name    = module.describe_and_saveuser.lambda_function_arn
  batch_size       = 1
  scaling_config {
    maximum_concurrency = 5
  }
  depends_on = [module.describe_and_saveuser]
}

module "describe_and_save_routing_profile" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-syncing-apis-images"
  image_tag         = "describeandsaveroutingprofile-${var.release_version}"
  function_name     = "admin-describeandsaveroutingprofile"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  memory_size       = 256
  lambda_timeout    = 30
  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

resource "aws_lambda_event_source_mapping" "describe_and_save_routing_profile_sqs" {
  event_source_arn = "arn:aws:sqs:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:${var.describe_and_save_routing_profile_sqs_name}"
  enabled          = true
  function_name    = module.describe_and_save_routing_profile.lambda_function_arn
  batch_size       = 1
  scaling_config {
    maximum_concurrency = 5
  }
  depends_on = [module.describe_and_save_routing_profile]
}

module "fetch_announcements" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "fetchannouncements-${var.release_version}"
  function_name     = "admin-fetchannouncements"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    cacheURL = var.elasticache_endpoint
    cacheURL = var.elasticache_endpoint
    queueUrl = "https://sqs.${data.aws_region.current.name}.amazonaws.com/${data.aws_caller_identity.current.account_id}/${var.announcement_sqs_name}"
  }
}

module "fetch_announcements_trigger" {
  source = "../../modules/event_bridge"

  env                  = var.env
  org                  = var.org
  account              = var.account
  event_name           = "fetchannouncements"
  schedule_expression  = "rate(15 minutes)"
  lambda_function_arn  = module.fetch_announcements.lambda_function_arn
  lambda_function_name = module.fetch_announcements.lambda_function_name
  depends_on           = [module.fetch_announcements]
}

module "sync_super_admin_configs" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "syncsuperadminconfigs-${var.release_version}"
  function_name     = "admin-syncsuperadminconfigs"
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

module "sync_super_admin_configs_trigger" {
  source = "../../modules/event_bridge"

  env                  = var.env
  org                  = var.org
  account              = var.account
  event_name           = "syncsuperadminconfigs"
  schedule_expression  = "rate(60 minutes)"
  lambda_function_arn  = module.sync_super_admin_configs.lambda_function_arn
  lambda_function_name = module.sync_super_admin_configs.lambda_function_name
  depends_on           = [module.sync_super_admin_configs]
}

################################################ API Gateway Deployment #############################################################################################

resource "aws_api_gateway_deployment" "admin_apis" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  description = "Deployment for thirdparty API"
  depends_on = [
    module.unresolved_email_report_api,
    module.resolved_email_report_api,
    module.email_detail_summary_report_activities_api,
    module.email_detail_summary_report_api,
    module.delete_forwarded_email_address_api,
    module.update_forwarded_email_address_api,
    module.get_forwarded_email_address_api,
    module.add_forwarded_email_address_api,
    module.delete_announcement_api,
    module.abandoned_contact_rate_report_api,
    module.task_report_api,
    module.get_all_dashboard_data_api,
    module.get_recording_deletion_report_api,
    module.get_contacts_by_tag_id_api,
    module.wrapup_detail_report_api,
    module.contact_detail_summary_api,
    module.sync_queues_api,
    module.update_application_configurationsv2_api,
    module.get_outbound_sms_report_api,
    module.queue_metric_summary_report_api,
    module.outbound_calling_report_api,
    module.create_social_media_config_api,
    module.update_social_media_config_api,
    module.get_routingprofile_api,
    module.get_all_social_media_configs_api,
    module.delete_social_media_config_api,
    module.get_queue_hop_api,
    module.getabandoned_call_detail_report_api,
    module.wrapup_comparison_api,
    module.get_agent_feedback_report_api,
    module.schedule_callback_report_api,
    module.sla_report_api,
    module.contact_detail_report_api,
    module.get_crm_report_api,
    module.save_dashboard_data_api,
    module.get_queue_reports_with_agent_metrics_api,
    module.tag_detail_report_api,
    module.login_logout_report_api,
    module.delete_dashboard_data_api,
    module.interaction_explorer_api,
    module.tag_comparison_api,
    module.get_agent_call_summary_report_api,
    module.get_reporting_filters_api,
    module.get_proifle_mappings_api,
    module.update_proifle_mappings_api,
    module.first_call_resolution_report_api,
    module.get_agent_state_detail_report_api,
    module.delete_contact_wrapup_tag_api,
    module.insert_contact_wrapup_tag_api,
    module.get_all_queues_api,
    module.update_contact_wrapup_and_tags_api,
    module.delete_organization_api,
    module.get_agent_detail_report_api,
    module.delete_organization_ddi_api,
    module.add_favourite_filterinto_ie_api,
    module.agent_consumption_detail_api,
    module.update_dashboard_data_api,
    module.delete_call_recordings_api,
    module.get_presigned_url_ie_api,
    module.get_agents_info_api,
    module.get_email_thread_function_api,
    module.getwrapupand_tags_api,
    module.get_favourite_filterinto_ie_api,
    module.get_metadata_ie_api,
    module.get_organization_ddi_api,
    module.get_routing_profile_api,
    module.update_organization_ddi_api,
    module.delete_dashboard_design_api,
    module.update_organization_api,
    module.get_announcement_api,
    module.create_announcement_api,
    module.get_dashboard_list_api,
    module.get_dashboard_design_data_api,
    module.update_dashboard_design_api,
    module.create_organization_api,
    module.create_dashboard_design_api,
    module.create_organization_ddi_api,
    module.update_announcement_api,
    module.get_application_configurations_api,
    module.get_organization_api,
    module.update_email_settings_api,
    module.get_email_settings_api,
    module.update_variable_layout_api,
    module.get_variable_layout_api,
    module.delete_message_template_api,
    module.get_message_template_api,
    module.update_message_template_api,
    module.create_message_template_api,
    module.delete_organization_email_api,
    module.get_organization_email_api,
    module.update_organization_email_api,
    module.create_organization_email_api,
    module.delete_organization_facebook_api,
    module.get_organization_facebook_api,
    module.update_organization_facebook_api,
    module.create_organization_facebook_api,
    module.delete_organization_whatsapp_api,
    module.get_organization_whatsapp_api,
    module.update_organization_whatsapp_api,
    module.create_organization_whatsapp_api,
    module.create_phone_book_api,
    module.get_agent_directory_api,
    module.update_phone_book_api,
    module.delete_phone_book_api,
    module.delete_category_template_api,
    module.get_category_template_api,
    module.update_category_template_api,
    module.create_category_template_api,
    module.validate_customer_id_api,
    module.create_category_api,
    module.create_tag_api,
    module.create_wrapup_api,
    module.delete_category_api,
    module.delete_tag_api,
    module.delete_wrapup_api,
    module.get_category_api,
    module.get_tag_api,
    module.get_wrapup_api,
    module.update_category_api,
    module.update_category_codes_api,
    module.update_tag_api,
    module.update_wrapup_api,
    module.request_forgot_password_api,
    module.update_password_api,
    module.create_organization_sms_api,
    module.update_organization_sms_api,
    module.delete_organization_sms_api,
    module.get_organization_sms_api,
    module.create_crm_fields_api,
    module.get_crm_fields_api,
    module.update_crm_fields_api,
    module.get_audit_logs_api,
    module.get_crm_data_api,
    module.update_crm_data_api,
    module.create_workflow_action_api,
    module.get_all_actions_api,
    module.updatework_flow_action_api,
    module.get_workflow_action_api,
    module.delete_workflow_action_api,
    module.create_workflow_api,
    module.edit_workflow_api,
    module.get_all_workflows_api,
    module.get_workflow_by_id_api,
    module.delete_workflow_api,
    module.workflow_associated_with_queue_api,
    module.get_queues_with_associated_workflow_api,
    module.un_associate_workflow_api,
    module.create_login_logout_event_api,
    module.get_post_contact_sentiment_ie_api,
    module.email_report_queuewise_api,
    module.agent_efficiency_report_api,
    module.agent_productivity_report_api,
    module.get_crm_form_queues_api,
    module.update_crm_form_queues_api,
    module.get_crm_form_queues_usage_api
  ]
  triggers = {
    redeployment = sha1(jsonencode([
      module.delete_announcement_api,
      module.abandoned_contact_rate_report_api,
      module.task_report_api,
      module.get_all_dashboard_data_api,
      module.get_recording_deletion_report_api,
      module.get_contacts_by_tag_id_api,
      module.wrapup_detail_report_api,
      module.create_social_media_config_api,
      module.update_social_media_config_api,
      module.get_all_social_media_configs_api,
      module.delete_social_media_config_api,
      module.contact_detail_summary_api,
      module.get_outbound_sms_report_api,
      module.queue_metric_summary_report_api,
      module.outbound_calling_report_api,
      module.getabandoned_call_detail_report_api,
      module.wrapup_comparison_api,
      module.get_agent_feedback_report_api,
      module.schedule_callback_report_api,
      module.sla_report_api,
      module.contact_detail_report_api,
      module.get_crm_report_api,
      module.save_dashboard_data_api,
      module.get_queue_reports_with_agent_metrics_api,
      module.tag_detail_report_api,
      module.login_logout_report_api,
      module.delete_dashboard_data_api,
      module.interaction_explorer_api,
      module.get_queue_hop_api,
      module.tag_comparison_api,
      module.get_agent_call_summary_report_api,
      module.get_reporting_filters_api,
      module.first_call_resolution_report_api,
      module.get_agent_state_detail_report_api,
      module.unresolved_email_report_api,
      module.resolved_email_report_api,
      module.email_detail_summary_report_activities_api,
      module.email_detail_summary_report_api,
      module.delete_forwarded_email_address_api,
      module.update_forwarded_email_address_api,
      module.get_forwarded_email_address_api,
      module.get_routingprofile_api,
      module.add_forwarded_email_address_api,
      module.delete_contact_wrapup_tag_api,
      module.insert_contact_wrapup_tag_api,
      module.get_all_queues_api,
      module.update_contact_wrapup_and_tags_api,
      module.delete_organization_api,
      module.sync_queues_api,
      module.get_agent_detail_report_api,
      module.delete_organization_ddi_api,
      module.add_favourite_filterinto_ie_api,
      module.agent_consumption_detail_api,
      module.update_dashboard_data_api,
      module.delete_call_recordings_api,
      module.get_presigned_url_ie_api,
      module.get_agents_info_api,
      module.get_email_thread_function_api,
      module.getwrapupand_tags_api,
      module.get_favourite_filterinto_ie_api,
      module.get_metadata_ie_api,
      module.get_organization_ddi_api,
      module.get_routing_profile_api,
      module.update_organization_ddi_api,
      module.delete_dashboard_design_api,
      module.update_organization_api,
      module.get_announcement_api,
      module.create_announcement_api,
      module.get_dashboard_list_api,
      module.get_dashboard_design_data_api,
      module.update_dashboard_design_api,
      module.create_organization_api,
      module.create_dashboard_design_api,
      module.create_organization_ddi_api,
      module.update_announcement_api,
      module.get_application_configurations_api,
      module.get_organization_api,
      module.update_email_settings_api,
      module.get_email_settings_api,
      module.update_variable_layout_api,
      module.get_variable_layout_api,
      module.delete_message_template_api,
      module.get_message_template_api,
      module.update_message_template_api,
      module.create_message_template_api,
      module.delete_organization_email_api,
      module.get_organization_email_api,
      module.update_organization_email_api,
      module.create_organization_email_api,
      module.delete_organization_facebook_api,
      module.get_organization_facebook_api,
      module.update_organization_facebook_api,
      module.create_organization_facebook_api,
      module.delete_organization_whatsapp_api,
      module.get_organization_whatsapp_api,
      module.update_organization_whatsapp_api,
      module.create_organization_whatsapp_api,
      module.create_phone_book_api,
      module.get_agent_directory_api,
      module.update_phone_book_api,
      module.delete_phone_book_api,
      module.delete_category_template_api,
      module.get_category_template_api,
      module.update_category_template_api,
      module.create_category_template_api,
      module.validate_customer_id_api,
      module.create_category_api,
      module.create_tag_api,
      module.create_wrapup_api,
      module.delete_category_api,
      module.delete_tag_api,
      module.delete_wrapup_api,
      module.get_category_api,
      module.get_tag_api,
      module.get_wrapup_api,
      module.update_category_api,
      module.update_category_codes_api,
      module.update_tag_api,
      module.update_wrapup_api,
      module.request_forgot_password_api,
      module.update_password_api,
      module.create_organization_sms_api,
      module.update_organization_sms_api,
      module.delete_organization_sms_api,
      module.get_organization_sms_api,
      module.create_crm_fields_api,
      module.get_crm_fields_api,
      module.update_crm_fields_api,
      module.get_audit_logs_api,
      module.get_crm_data_api,
      module.update_crm_data_api,
      module.create_workflow_action_api,
      module.get_all_actions_api,
      module.updatework_flow_action_api,
      module.get_workflow_action_api,
      module.delete_workflow_action_api,
      module.create_workflow_api,
      module.edit_workflow_api,
      module.get_all_workflows_api,
      module.get_workflow_by_id_api,
      module.delete_workflow_api,
      module.workflow_associated_with_queue_api,
      module.get_queues_with_associated_workflow_api,
      module.un_associate_workflow_api,
      module.create_login_logout_event_api,
      module.get_post_contact_sentiment_ie_api,
      module.email_report_queuewise_api,
      module.agent_efficiency_report_api,
      module.agent_productivity_report_api,
      module.get_crm_form_queues_api,
      module.update_crm_form_queues_api,
      module.get_crm_form_queues_usage_api
    ]))
  }

  lifecycle {
    create_before_destroy = true
  }

}

resource "aws_api_gateway_domain_name" "admin_apis" {
  domain_name     = var.custom_admin_api_url
  certificate_arn = var.rest_api_acm_arn
  security_policy = "TLS_1_2"

  endpoint_configuration {
    types = ["EDGE"]
  }
}

resource "aws_api_gateway_base_path_mapping" "admin_apis" {
  api_id      = aws_api_gateway_rest_api.admin_apis.id
  stage_name  = aws_api_gateway_stage.admin_apis.stage_name
  domain_name = aws_api_gateway_domain_name.admin_apis.domain_name
}

resource "aws_api_gateway_stage" "admin_apis" {
  rest_api_id   = aws_api_gateway_rest_api.admin_apis.id
  stage_name    = var.env
  deployment_id = aws_api_gateway_deployment.admin_apis.id
  depends_on    = [aws_api_gateway_deployment.admin_apis]
}

resource "aws_api_gateway_authorizer" "admin-api" {
  name                             = "admin-authorizer"
  rest_api_id                      = aws_api_gateway_rest_api.admin_apis.id
  provider_arns                    = [var.userpool_arn] #[module.aws_ssm_parameter.USERPOOL_ARN]
  identity_source                  = "method.request.header.Authorization"
  type                             = "COGNITO_USER_POOLS"
  authorizer_result_ttl_in_seconds = 0
}

module "create_admin_user" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "createadminuser-${var.release_version}"
  function_name     = "admin-createadminuser"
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

module "create_admin_user_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.create_admin_user.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.adminusers.id     # ← Same resource
  lambda_function_name       = module.create_admin_user.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}


module "get_admin_users" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getadminusers-${var.release_version}"
  function_name     = "admin-getadminusers"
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

module "get_admin_users_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_admin_users.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.adminusers.id     # ← Same resource
  lambda_function_name       = module.get_admin_users.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = false
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "get_admin_users_v2" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getadminusersv2-${var.release_version}"
  function_name     = "admin-getadminusersv2"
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

module "get_admin_users_v2_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_admin_users_v2.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.adminusers_v2_resource.id
  lambda_function_name       = module.get_admin_users_v2.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}
module "create_admin_user_v2" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "createadminuserv2-${var.release_version}"
  function_name     = "admin-createadminuserv2"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    cacheURL            = var.elasticache_endpoint
    queueUrl            = "https://sqs.${data.aws_region.current.name}.amazonaws.com/${data.aws_caller_identity.current.account_id}/${var.admin_audit_logs_sqs_name}"
    cognitoUserPoolId   = var.cognito_user_pool_id
    cognito_region      = data.aws_region.current.name
  }
}

module "create_admin_user_v2_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.create_admin_user_v2.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.adminusers_v2_resource.id
  lambda_function_name       = module.create_admin_user_v2.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = false
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}
module "update_admin_user_status" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "updateadminuserstatus-${var.release_version}"
  function_name     = "admin-updateadminuserstatus"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    cacheURL          = var.elasticache_endpoint
    queueUrl          = "https://sqs.${data.aws_region.current.name}.amazonaws.com/${data.aws_caller_identity.current.account_id}/${var.admin_audit_logs_sqs_name}"
    cognitoUserPoolId   = var.cognito_user_pool_id
    cognito_region      = data.aws_region.current.name
  }
}

module "update_admin_user_status_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "PATCH"
  lambda_function_invoke_arn = module.update_admin_user_status.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.adminusers_v2_status_resource.id
  lambda_function_name       = module.update_admin_user_status.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "delete_admin_user" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "deleteadminuser-${var.release_version}"
  function_name     = "admin-deleteadminuser"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    cacheURL          = var.elasticache_endpoint
    queueUrl          = "https://sqs.${data.aws_region.current.name}.amazonaws.com/${data.aws_caller_identity.current.account_id}/${var.admin_audit_logs_sqs_name}"
    cognitoUserPoolId = var.cognito_user_pool_id
    cognito_region    = data.aws_region.current.name
  }
}

module "delete_admin_user_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "DELETE"
  lambda_function_invoke_arn = module.delete_admin_user.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.adminusers_v2_id_resource.id
  lambda_function_name       = module.delete_admin_user.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}
module "get_admin_user_by_id" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getadminuserbyid-${var.release_version}"
  function_name     = "admin-getadminuserbyid"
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

module "get_admin_user_by_id_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_admin_user_by_id.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.adminusers_v2_id_resource.id
  lambda_function_name       = module.get_admin_user_by_id.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = false
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}
module "update_admin_user" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "updateadminuser-${var.release_version}"
  function_name     = "admin-updateadminuser"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    cacheURL = var.elasticache_endpoint
    queueUrl = "https://sqs.${data.aws_region.current.name}.amazonaws.com/${data.aws_caller_identity.current.account_id}/${var.admin_audit_logs_sqs_name}"
    cognitoUserPoolId = var.cognito_user_pool_id
    cognito_region    = data.aws_region.current.name
  }
}

module "update_admin_user_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "PUT"
  lambda_function_invoke_arn = module.update_admin_user.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.adminusers_v2_id_resource.id
  lambda_function_name       = module.update_admin_user.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = false
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}
module "get_admin_user_permissions" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getadminuserpermissions-${var.release_version}"
  function_name     = "admin-getadminuserpermissions"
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

module "get_admin_user_permissions_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_admin_user_permissions.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.adminusers_v2_permissions_resource.id
  lambda_function_name       = module.get_admin_user_permissions.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

# ######################### CRM Form APIs #####################################

module "create_crm_form" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "createcrmform-${var.release_version}"
  function_name     = "admin-createcrmform"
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

module "create_crm_form_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.create_crm_form.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.crmform_resource.id
  lambda_function_name       = module.create_crm_form.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}


module "update_crm_form" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "updatecrmform-${var.release_version}"
  function_name     = "admin-updatecrmform"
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

module "update_crm_form_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "PUT"
  lambda_function_invoke_arn = module.update_crm_form.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.crmform_resource.id
  lambda_function_name       = module.update_crm_form.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = false
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "delete_crm_form" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "deletecrmform-${var.release_version}"
  function_name     = "admin-deletecrmform"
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

module "delete_crm_form_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "DELETE"
  lambda_function_invoke_arn = module.delete_crm_form.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.crmform_resource.id
  lambda_function_name       = module.delete_crm_form.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = false
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "get_crm_form" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getcrmform-${var.release_version}"
  function_name     = "admin-getcrmform"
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

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_crm_form.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.crmform_resource.id
  lambda_function_name       = module.get_crm_form.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = false
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "get_crm_form_list" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getcrmformlist-${var.release_version}"
  function_name     = "admin-getcrmformlist"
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

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_crm_form_list.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.crmform_list_resource.id
  lambda_function_name       = module.get_crm_form_list.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "update_crm_form_status" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "updatecrmformstatus-${var.release_version}"
  function_name     = "admin-updatecrmformstatus"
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

module "update_crm_form_status_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "PATCH"
  lambda_function_invoke_arn = module.update_crm_form_status.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.crmform_status_resource.id
  lambda_function_name       = module.update_crm_form_status.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

# ######################### CRM Form Queue APIs #####################################

module "get_crm_form_queues" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getcrmformqueues-${var.release_version}"
  function_name     = "admin-getcrmformqueues"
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

module "get_crm_form_queues_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_crm_form_queues.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.crmform_queues_resource.id
  lambda_function_name       = module.get_crm_form_queues.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "update_crm_form_queues" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "updatecrmformqueues-${var.release_version}"
  function_name     = "admin-updatecrmformqueues"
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

module "update_crm_form_queues_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "PUT"
  lambda_function_invoke_arn = module.update_crm_form_queues.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.crmform_queues_resource.id
  lambda_function_name       = module.update_crm_form_queues.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = false
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "get_crm_form_queues_usage" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getcrmformqueuesusage-${var.release_version}"
  function_name     = "admin-getcrmformqueuesusage"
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

module "get_crm_form_queues_usage_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_crm_form_queues_usage.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.crmform_queues_usage_resource.id
  lambda_function_name       = module.get_crm_form_queues_usage.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "get_crm_form_data" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getcrmformdata-${var.release_version}"
  function_name     = "admin-getcrmformdata"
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

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_crm_form_data.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.crmform_data_resource.id
  lambda_function_name       = module.get_crm_form_data.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}



module "create_role" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "createrole-${var.release_version}"
  function_name     = "admin-createrole"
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

module "create_role_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.create_role.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.roles_resource.id
  lambda_function_name       = module.create_role.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "get_roles" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getroles-${var.release_version}"
  function_name     = "admin-getroles"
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

module "get_roles_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_roles.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.roles_resource.id
  lambda_function_name       = module.get_roles.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = false
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

######################### Get Role By ID #####################################

module "get_role_by_id" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getrolebyid-${var.release_version}"
  function_name     = "admin-getrolebyid"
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

module "get_role_by_id_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_role_by_id.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.roles_id_resource.id
  lambda_function_name       = module.get_role_by_id.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

######################### Update Role #####################################

module "update_role" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "updaterole-${var.release_version}"
  function_name     = "admin-updaterole"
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

module "update_role_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "PUT"
  lambda_function_invoke_arn = module.update_role.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.roles_id_resource.id
  lambda_function_name       = module.update_role.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = false
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

######################### Update Role Permissions #####################################

module "update_role_permissions" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "updaterolepermissions-${var.release_version}"
  function_name     = "admin-updaterolepermissions"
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

module "update_role_permissions_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "PUT"
  lambda_function_invoke_arn = module.update_role_permissions.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.roles_id_permissions_resource.id
  lambda_function_name       = module.update_role_permissions.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "delete_role" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "deleterole-${var.release_version}"
  function_name     = "admin-deleterole"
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

module "delete_role_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "DELETE"
  lambda_function_invoke_arn = module.delete_role.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.roles_id_resource.id
  lambda_function_name       = module.delete_role.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = false
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

module "get_admin_permissions" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getadminpermissions-${var.release_version}"
  function_name     = "admin-getadminpermissions"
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

module "get_admin_permissions_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_admin_permissions.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.admin_permissions_resource.id
  lambda_function_name       = module.get_admin_permissions.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}



################################################################################
# Internal Call Logs History API
################################################################################

module "admin_get_internal_call_logs_history" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag         = "getinternalcalllogshistory-${var.release_version}"
  function_name     = "admin-getinternalcalllogshistory"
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

module "admin_get_internal_call_logs_history_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.admin_get_internal_call_logs_history.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.admin_omnicall_interactions_history_resource.id
  lambda_function_name       = module.admin_get_internal_call_logs_history.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

######################### Seed Super Admin Role (POST /admin/roles/seed) #####################################

module "seed_super_admin_role" {
  source = "../../modules/lambda_function"

  repository_name        = "${var.org}-${var.account}-${var.env}-admin-apis-images"
  image_tag              = "seedsuperadminrole-${var.release_version}"
  function_name          = "admin-seedsuperadminrole"
  lambda_role_arn        = var.lambda_role_arn
  maximum_retry_attempts = 0
  subnet_for_lambda      = var.subnet_for_lambda
  sg_for_lambda          = var.sg_for_lambda
  env                    = var.env
  org                    = var.org
  account                = var.account
  lambda_timeout         = 300

  env_vars = {
    cacheURL          = var.elasticache_endpoint
    cognitoUserPoolId = var.cognito_user_pool_id
    cognito_region    = data.aws_region.current.name
  }
}

module "seed_super_admin_role_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.admin_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.seed_super_admin_role.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.roles_seed_resource.id
  lambda_function_name       = module.seed_super_admin_role.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.admin_apis.execution_arn
  create_options_method      = true
  authorization_type         = "COGNITO_USER_POOLS"
  authorizer_id              = aws_api_gateway_authorizer.admin-api.id
}

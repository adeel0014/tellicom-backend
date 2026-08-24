module "agent_state_change" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "agentstatechange-${var.release_version}"
  function_name     = "supervisor-agentstatechange"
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

module "agent_state_change_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                  = "POST"
  lambda_function_invoke_arn   = module.agent_state_change.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.change_agent_status_subresource.id
  lambda_function_name         = module.agent_state_change.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "CUSTOM"
  authorizer_id                = aws_api_gateway_authorizer.agent-auth-api.id

}

module "get_agent_by_team" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "getagentbyteam-${var.release_version}"
  function_name     = "supervisor-getagentbyteam"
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

module "get_agent_by_team_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_agent_by_team.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.get_agents_by_team_subresource.id
  lambda_function_name       = module.get_agent_by_team.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "silent_monitoring" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "callinformationsilentmonitering-${var.release_version}"
  function_name     = "supervisor-silentmonitoring"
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

module "silent_monitoring_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                  = "GET"
  lambda_function_invoke_arn   = module.silent_monitoring.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.silent_monitoring_subresource.id
  lambda_function_name         = module.silent_monitoring.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "CUSTOM"
  authorizer_id                = aws_api_gateway_authorizer.agent-auth-api.id

}

module "transcript_and_recording" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "getcalltranscriptandrecording-${var.release_version}"
  function_name     = "supervisor-getrecordings"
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

module "transcript_and_recording_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                  = "GET"
  lambda_function_invoke_arn   = module.transcript_and_recording.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.transcript_and_recording_subresource.id
  lambda_function_name         = module.transcript_and_recording.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "CUSTOM"
  authorizer_id                = aws_api_gateway_authorizer.agent-auth-api.id

}

module "supervisor_nps" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "getnpsscoresupervisor-${var.release_version}"
  function_name     = "supervisor-npssupervisor"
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

module "supervisor_nps_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                  = "GET"
  lambda_function_invoke_arn   = module.supervisor_nps.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.supervisor_nps_subresource.id
  lambda_function_name         = module.supervisor_nps.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "CUSTOM"
  authorizer_id                = aws_api_gateway_authorizer.agent-auth-api.id

}

module "supervisor_queue_sla" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "getqueuesla-${var.release_version}"
  function_name     = "supervisor-getqueuesla"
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

module "supervisor_queue_sla_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                  = "GET"
  lambda_function_invoke_arn   = module.supervisor_queue_sla.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.queue_sla_subresource.id
  lambda_function_name         = module.supervisor_queue_sla.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "CUSTOM"
  authorizer_id                = aws_api_gateway_authorizer.agent-auth-api.id

}

module "queue_stats" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "getqueuestats-${var.release_version}"
  function_name     = "supervisor-getqueuestats"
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

module "queue_stats_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.queue_stats.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.queue_stats_subresource.id
  lambda_function_name       = module.queue_stats.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true

  authorization_type = "CUSTOM"
  authorizer_id      = aws_api_gateway_authorizer.agent-auth-api.id
}

module "get_wrapup_data" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "getwrapupdata-${var.release_version}"
  function_name     = "supervisor-getwrapupdata"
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

module "get_wrapup_data_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                  = "GET"
  lambda_function_invoke_arn   = module.get_wrapup_data.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.get_wrapup_data_subresource.id
  lambda_function_name         = module.get_wrapup_data.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "CUSTOM"
  authorizer_id                = aws_api_gateway_authorizer.agent-auth-api.id

}

module "delete_call_recordings" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "deletecallrecordings-${var.release_version}"
  function_name     = "supervisor-deletecallrecordings"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  lambda_timeout    = 30
  memory_size       = 256
  env               = var.env
  org               = var.org
  account           = var.account

  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "delete_call_recordings_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "DELETE"
  lambda_function_invoke_arn = module.delete_call_recordings.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.interactionexplorer_subresource.id
  lambda_function_name       = module.delete_call_recordings.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "interactionexplorer" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "interactionexplorer-${var.release_version}"
  function_name     = "supervisor-interactionexplorer"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  lambda_timeout    = 30
  memory_size       = 256
  env               = var.env
  org               = var.org
  account           = var.account

  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "interactionexplorer_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.interactionexplorer.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.interactionexplorer_subresource.id
  lambda_function_name       = module.interactionexplorer.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = false
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "add_favourite_filterinto_ie" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "addfavouritefilterintoie-${var.release_version}"
  function_name     = "supervisor-addfavourite"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  lambda_timeout    = 30
  memory_size       = 256
  env               = var.env
  org               = var.org
  account           = var.account

  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "add_favourite_filterinto_ie_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                  = "POST"
  lambda_function_invoke_arn   = module.add_favourite_filterinto_ie.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.add_favourite_subresource.id
  lambda_function_name         = module.add_favourite_filterinto_ie.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "CUSTOM"
  authorizer_id                = aws_api_gateway_authorizer.agent-auth-api.id

}

module "delete_favourite_filterinto_ie" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "deletefavouritefilterfromie-${var.release_version}"
  function_name     = "supervisor-deletefavourite"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  lambda_timeout    = 30
  memory_size       = 256
  env               = var.env
  org               = var.org
  account           = var.account

  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "delete_favourite_filterinto_ie_api" {
  source = "../../modules/api_gateway"

  rest_api_id                  = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                  = "GET"
  lambda_function_invoke_arn   = module.delete_favourite_filterinto_ie.lambda_function_invoke_arn
  resource_id                  = aws_api_gateway_resource.delete_favourite_subresource.id
  lambda_function_name         = module.delete_favourite_filterinto_ie.lambda_function_name
  execution_arn                = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method        = true
  api_gateway_integration_type = "AWS"
  authorization_type           = "CUSTOM"
  authorizer_id                = aws_api_gateway_authorizer.agent-auth-api.id

}

module "metadata_ie" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "getmetadataie-${var.release_version}"
  function_name     = "supervisor-getmetadataie"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  lambda_timeout    = 30
  memory_size       = 256
  env               = var.env
  org               = var.org
  account           = var.account

  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "metadata_ie_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.metadata_ie.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.metadata_ie_subresource.id
  lambda_function_name       = module.metadata_ie.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "presignedurl_ie" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "getpresignedurlie-${var.release_version}"
  function_name     = "supervisor-getpresignedurlie"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  lambda_timeout    = 30
  memory_size       = 256
  env               = var.env
  org               = var.org
  account           = var.account

  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "presignedurl_ie_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.presignedurl_ie.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.presignedurl_ie_subresource.id
  lambda_function_name       = module.presignedurl_ie.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "getagentcallhistory" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "getagentcallhistory-${var.release_version}"
  function_name     = "supervisor-getagentcallhistory"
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

module "getagentcallhistory_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.getagentcallhistory.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.getagentcallhistory_subresource.id
  lambda_function_name       = module.getagentcallhistory.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "getagentstatehistory" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "getagentstatehistory-${var.release_version}"
  function_name     = "supervisor-getagentstatehistory"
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

module "getagentstatehistory_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.getagentstatehistory.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.getagentstatehistory_subresource.id
  lambda_function_name       = module.getagentstatehistory.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "callsilentmonitoring" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "callsilentmonitoring-${var.release_version}"
  function_name     = "supervisor-callsilentmonitoring"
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

module "callsilentmonitoring_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.callsilentmonitoring.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.teammonitoring_callsmonitor_subresource.id
  lambda_function_name       = module.callsilentmonitoring.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "teamstatistics" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "teamstatistics-${var.release_version}"
  function_name     = "supervisor-teamStatistics"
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

module "teamstatistics_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.teamstatistics.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.teamstatistics_subresource.id
  lambda_function_name       = module.teamstatistics.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "get_agents_avatar" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "getagentsavatar-${var.release_version}"
  function_name     = "supervisor-getagentsavatar"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  env               = var.env
  org               = var.org
  account           = var.account
  env_vars = {
    bucketName = var.data_bucket_name
    cacheURL   = var.elasticache_endpoint
  }
}

module "get_agents_avatar_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.get_agents_avatar.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.get_agents_avatar_subresource.id
  lambda_function_name       = module.get_agents_avatar.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "fetchweeklydata" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "fetchweeklydata-${var.release_version}"
  function_name     = "supervisor-fetchweeklydata"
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

module "fetchweeklydata_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.fetchweeklydata.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.fetchweeklydata_subresource.id
  lambda_function_name       = module.fetchweeklydata.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "agentoccupancy" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "getagentoccupancy-${var.release_version}"
  function_name     = "supervisor-getAgentOccupancy"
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

module "agentoccupancy_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.agentoccupancy.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.agentoccupancy_subresource.id
  lambda_function_name       = module.agentoccupancy.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "getfavouritefilter" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "getfavouritefilterintoie-${var.release_version}"
  function_name     = "supervisor-getfavouritefilter"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  lambda_timeout    = 30
  memory_size       = 256
  env               = var.env
  org               = var.org
  account           = var.account

  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "getfavouritefilter_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.getfavouritefilter.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.get_favouritefilter_subresource.id
  lambda_function_name       = module.getfavouritefilter.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "saveemaildraft" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "saveemaildraft-${var.release_version}"
  function_name     = "supervisor-saveemaildraft"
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

module "saveemaildraft_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.saveemaildraft.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.email_draft_subresource.id
  lambda_function_name       = module.saveemaildraft.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "getemaildraft" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "getemaildraft-${var.release_version}"
  function_name     = "supervisor-getemaildraft"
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

module "getemaildraft_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.getemaildraft.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.email_draft_subresource.id
  lambda_function_name       = module.getemaildraft.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

  create_options_method = false
}

module "deleteemaildraft" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "deleteemaildraft-${var.release_version}"
  function_name     = "supervisor-deleteemaildraft"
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

module "deleteemaildraft_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "DELETE"
  lambda_function_invoke_arn = module.deleteemaildraft.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.email_draft_subresource.id
  lambda_function_name       = module.deleteemaildraft.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

  create_options_method = false
}

module "updateemaildraft" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "updateemaildraft-${var.release_version}"
  function_name     = "supervisor-updateemaildraft"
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

module "updateemaildraft_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "PUT"
  lambda_function_invoke_arn = module.updateemaildraft.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.email_draft_subresource.id
  lambda_function_name       = module.updateemaildraft.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

  create_options_method = false
}

module "sentiment" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "getrealtimesentiment-${var.release_version}"
  function_name     = "supervisor-sentiment"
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

module "sentiment_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.sentiment.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.sentiment_subresource.id
  lambda_function_name       = module.sentiment.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

  create_options_method = true
}

module "delete_contact_wrapup_tag" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "deletecontactwrapuptag-${var.release_version}"
  function_name     = "supervisor-deleteWrapupTag"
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

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "DELETE"
  lambda_function_invoke_arn = module.delete_contact_wrapup_tag.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.wrapupsandtags_subresource.id
  lambda_function_name       = module.delete_contact_wrapup_tag.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

  create_options_method = true
}

module "insert_contact_wrapup_tag" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "insertcontactwrapuptag-${var.release_version}"
  function_name     = "supervisor-insertWrapupTag"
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

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.insert_contact_wrapup_tag.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.wrapupsandtags_subresource.id
  lambda_function_name       = module.insert_contact_wrapup_tag.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

  create_options_method = false
}

module "get_post_contact_sentiment_ie" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "getpostcontactsentimentie-${var.release_version}"
  function_name     = "supervisor-gtposcontacsentimentie"
  lambda_role_arn   = var.lambda_role_arn
  subnet_for_lambda = var.subnet_for_lambda
  sg_for_lambda     = var.sg_for_lambda
  lambda_timeout    = 30
  memory_size       = 256
  env               = var.env
  org               = var.org
  account           = var.account

  env_vars = {
    cacheURL = var.elasticache_endpoint
  }
}

module "get_post_contact_sentiment_ie_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_post_contact_sentiment_ie.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.sentiment_contactid_resource.id
  lambda_function_name       = module.get_post_contact_sentiment_ie.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "get_filter_queues" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "getfilterqueues-${var.release_version}"
  function_name     = "supervisor-getfilterqueues"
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

module "get_filter_queues_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_filter_queues.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.get_filter_queues_subresource.id
  lambda_function_name       = module.get_filter_queues.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "supervisor_search_cases" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "searchcases-${var.release_version}"
  function_name     = "supervisor-searchcases"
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

module "supervisor_search_cases_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.supervisor_search_cases.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.supervisor_search_cases_subresource.id
  lambda_function_name       = module.supervisor_search_cases.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "get_cases_field_options" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "getcasesfieldoptions-${var.release_version}"
  function_name     = "supervisor-getcasesfieldoptions"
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

module "get_cases_field_options_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.get_cases_field_options.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.get_cases_field_options_subresource.id
  lambda_function_name       = module.get_cases_field_options.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "get_case_statistics" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "getcasestatistics-${var.release_version}"
  function_name     = "supervisor-getcasestatistics"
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

module "get_case_statistics_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_case_statistics.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.get_case_statistics_subresource.id
  lambda_function_name       = module.get_case_statistics.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "screen_recording_url_ie" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "getscreenrecordingurlie-${var.release_version}"
  function_name     = "supervisor-getscreenrecordingurl"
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

module "screen_recording_url_ie_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.screen_recording_url_ie.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.screen_recording_url_ie_subresource.id
  lambda_function_name       = module.screen_recording_url_ie.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "get_chat_stats" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "getchatstats-${var.release_version}"
  function_name     = "supervisor-getchatstats"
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

module "get_chat_stats_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.get_chat_stats.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.get_chat_stats_subresource.id
  lambda_function_name       = module.get_chat_stats.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}




module "get_agent_performance_stats" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "getagentperformancestats-${var.release_version}"
  function_name     = "supervisor-getagentperformancestats"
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

module "get_agent_performance_stats_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.get_agent_performance_stats.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.get_agent_performance_stats_subresource.id
  lambda_function_name       = module.get_agent_performance_stats.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "get_supervisor_routing_profiles" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "getsupervisorroutingprofiles-${var.release_version}"
  function_name     = "supervisor-getroutingprofiles"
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

module "get_supervisor_routing_profiles_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_supervisor_routing_profiles.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.get_supervisor_routing_profiles_subresource.id
  lambda_function_name       = module.get_supervisor_routing_profiles.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id

}

module "clear_contact" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "clearcontact-${var.release_version}"
  function_name     = "supervisor-clearcontact"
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

module "clear_contact_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.clear_contact.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.clear_contact_subresource.id
  lambda_function_name       = module.clear_contact.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

module "evaluation_performance" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "evaluationperformance-${var.release_version}"
  function_name     = "evaluation-evaluationperformance"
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

module "evaluation_performance_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.evaluation_performance.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.evaluation_performance_subresource.id
  lambda_function_name       = module.evaluation_performance.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

module "evaluation_performance_highlight" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "performancehighlight-${var.release_version}"
  function_name     = "evaluation-performancehighlight"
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

module "evaluation_performance_highlight_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.evaluation_performance_highlight.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.evaluation_performance_highlight_subresource.id
  lambda_function_name       = module.evaluation_performance_highlight.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

module "contacts_vs_evaluations" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "contactsvsevaluations-${var.release_version}"
  function_name     = "evaluation-contactsVsEvaluations"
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

module "contacts_vs_evaluations_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.contacts_vs_evaluations.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.contacts_vs_evaluations_subresource.id
  lambda_function_name       = module.contacts_vs_evaluations.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

module "source_comparison" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "sourcecomparison-${var.release_version}"
  function_name     = "evaluation-sourcecomparison"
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

module "source_comparison_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.source_comparison.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.source_comparison_subresource.id
  lambda_function_name       = module.source_comparison.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

module "channel_based" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "channelbased-${var.release_version}"
  function_name     = "evaluation-channelbased"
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

module "channel_based_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.channel_based.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.channel_based_subresource.id
  lambda_function_name       = module.channel_based.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

module "agent_wise_evaluations" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "agentwiseevaluations-${var.release_version}"
  function_name     = "evaluation-agentwise"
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

module "agent_wise_evaluations_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.agent_wise_evaluations.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.agent_wise_evaluations_subresource.id
  lambda_function_name       = module.agent_wise_evaluations.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

module "evaluations_vs_sentiments" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "evaluationsvssentiments-${var.release_version}"
  function_name     = "evaluation-evaluationsvssentiments"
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

module "evaluations_vs_sentiments_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.evaluations_vs_sentiments.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.evaluations_vs_sentiments_subresource.id
  lambda_function_name       = module.evaluations_vs_sentiments.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

module "contact_wise_evaluations" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "contactwiseevaluations-${var.release_version}"
  function_name     = "evaluation-contactwise"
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

module "contact_wise_evaluations_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.contact_wise_evaluations.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.contact_wise_evaluations_subresource.id
  lambda_function_name       = module.contact_wise_evaluations.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

module "evaluation_scorecard" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "evaluationscorecard-${var.release_version}"
  function_name     = "evaluation-scorecard"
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

module "evaluation_scorecard_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.evaluation_scorecard.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.evaluation_scorecard_subresource.id
  lambda_function_name       = module.evaluation_scorecard.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

module "get_evaluation_details" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "getevaluationdetails-${var.release_version}"
  function_name     = "evaluation-getevaluationdetails"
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

module "get_evaluation_details_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_evaluation_details.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.get_evaluation_details_subresource.id
  lambda_function_name       = module.get_evaluation_details.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

module "download_transcript" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "downloadtranscript-${var.release_version}"
  function_name     = "supervisor-downloadtranscript"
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

module "download_transcript_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.download_transcript.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.download_transcript_subresource.id
  lambda_function_name       = module.download_transcript.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = true
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

# ######################### Evaluation Dashboard APIs #####################################

module "get_evaluations_by_contact" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "getevaluationsbycontact-${var.release_version}"
  function_name     = "evaluation-getevaluationsbycontact"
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

module "get_evaluations_by_contact_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "GET"
  lambda_function_invoke_arn = module.get_evaluations_by_contact.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.contact_wise_evaluations_subresource.id
  lambda_function_name       = module.get_evaluations_by_contact.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = false
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

module "get_contact_evaluation_detail" {
  source = "../../modules/lambda_function"

  repository_name   = "${var.org}-${var.account}-${var.env}-supervisor-apis-images"
  image_tag         = "getcontactevaluationdetail-${var.release_version}"
  function_name     = "evaluation-getcontactevaluationdetail"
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

module "get_contact_evaluation_detail_api" {
  source = "../../modules/api_gateway"

  rest_api_id                = aws_api_gateway_rest_api.agent_auth_apis.id
  http_method                = "POST"
  lambda_function_invoke_arn = module.get_contact_evaluation_detail.lambda_function_invoke_arn
  resource_id                = aws_api_gateway_resource.get_evaluation_details_subresource.id
  lambda_function_name       = module.get_contact_evaluation_detail.lambda_function_name
  execution_arn              = aws_api_gateway_rest_api.agent_auth_apis.execution_arn
  create_options_method      = false
  authorization_type         = "CUSTOM"
  authorizer_id              = aws_api_gateway_authorizer.agent-auth-api.id
}

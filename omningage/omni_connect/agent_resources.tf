/* ////////////////////////////  AGENT //////////////////////////////////////////// */
data "aws_region" "current" {}
data "aws_caller_identity" "current" {}


resource "aws_api_gateway_rest_api" "agent_auth_apis" {
  name           = "${var.org}-${var.account}-${var.env}-agent-auth-apis-001"
  api_key_source = "HEADER"
  endpoint_configuration {
    types = ["REGIONAL"]
  }
  put_rest_api_mode = "overwrite"
}

resource "aws_api_gateway_resource" "main_auth_resource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id               #aws_api_gateway_rest_api.example.id
  parent_id   = aws_api_gateway_rest_api.agent_auth_apis.root_resource_id #aws_api_gateway_rest_api.example.root_resource_id
  path_part   = "auth"
}


resource "aws_api_gateway_resource" "login_auth_resource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id    #aws_api_gateway_rest_api.example.id
  parent_id   = aws_api_gateway_resource.main_auth_resource.id #aws_api_gateway_rest_api.example.root_resource_id
  path_part   = "login"
}


resource "aws_api_gateway_resource" "main_agent_resource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_rest_api.agent_auth_apis.root_resource_id
  path_part   = "agent"
}

resource "aws_api_gateway_resource" "forwarded_email_address_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "forwarded-email-address"
}


resource "aws_api_gateway_resource" "data_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "data"
}

resource "aws_api_gateway_resource" "crm_agent_resource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.data_subresource.id
  path_part   = "crm"
}

resource "aws_api_gateway_resource" "configuration_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "configuration"
}

resource "aws_api_gateway_resource" "agentstatuschange_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "agentsupervisorstatuschange"
}

resource "aws_api_gateway_resource" "teamstats_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "teamstats"
}

resource "aws_api_gateway_resource" "directory_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "directory"
}

resource "aws_api_gateway_resource" "interaction_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "interaction"
}

resource "aws_api_gateway_resource" "activities_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.interaction_subresource.id
  path_part   = "activities"
}

resource "aws_api_gateway_resource" "outbound_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.interaction_subresource.id
  path_part   = "outbound"
}

resource "aws_api_gateway_resource" "availability_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "availability"
}

resource "aws_api_gateway_resource" "get_routingprofile_queues_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "routingprofilequeues"
}

resource "aws_api_gateway_resource" "get_customer_profiles_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "profile"
}

resource "aws_api_gateway_resource" "create_related_items_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "createrelateditems"
}

resource "aws_api_gateway_resource" "search_related_items_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "searchrelateditems"
}

resource "aws_api_gateway_resource" "delete_related_item_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "deleterelateditem"
}

resource "aws_api_gateway_resource" "get_case_audit_events_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "caseauditevents"
}

resource "aws_api_gateway_resource" "get_contact_details_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "getcontactdetails"
}

resource "aws_api_gateway_resource" "search_cases_for_contact_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "searchcases"
}

resource "aws_api_gateway_resource" "customer_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "customer"
}

resource "aws_api_gateway_resource" "customer_interaction_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.customer_subresource.id
  path_part   = "interaction"
}
resource "aws_api_gateway_resource" "template_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "template"
}

resource "aws_api_gateway_resource" "nps_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "nps"
}

resource "aws_api_gateway_resource" "security_profile_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "securityprofile"
}

resource "aws_api_gateway_resource" "getallagentstatus_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "getallagentstatus"
}

resource "aws_api_gateway_resource" "getQueuesStatsagentDashboard_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "getQueuesStatsagentDashboard"
}

resource "aws_api_gateway_resource" "crmlitedata_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "crmlitedata"
}

resource "aws_api_gateway_resource" "getcrmliteagent_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "getcrmliteagent"
}

resource "aws_api_gateway_resource" "customerinstanceconfiguration_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "customerinstanceconfiguration"
}

resource "aws_api_gateway_resource" "setting_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "setting"
}

resource "aws_api_gateway_resource" "avatar_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.setting_subresource.id
  path_part   = "avatar"
}

resource "aws_api_gateway_resource" "avatar_agent_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.setting_subresource.id
  path_part   = "avataragent"
}

resource "aws_api_gateway_resource" "layout_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "layout"
}

resource "aws_api_gateway_resource" "workflows_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "workflows"
}

resource "aws_api_gateway_resource" "performance_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "performance"
}

resource "aws_api_gateway_resource" "notification_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "notification"
}

resource "aws_api_gateway_resource" "agenttoagentcall_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "agenttoagentcall"
}

resource "aws_api_gateway_resource" "ctr_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "ctr"
}

resource "aws_api_gateway_resource" "feedback_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "feedback"
}

resource "aws_api_gateway_resource" "chat_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "chat"
}

resource "aws_api_gateway_resource" "web_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.chat_subresource.id
  path_part   = "web"
}

resource "aws_api_gateway_resource" "whatsapp_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.chat_subresource.id
  path_part   = "whatsapp"
}

resource "aws_api_gateway_resource" "translation_chat_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.chat_subresource.id
  path_part   = "translation"
}

resource "aws_api_gateway_resource" "historical_translation_chat_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.translation_chat_subresource.id
  path_part   = "historical"
}

resource "aws_api_gateway_resource" "journey_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.customer_subresource.id
  path_part   = "journey"
}

resource "aws_api_gateway_resource" "email_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "email"
}

resource "aws_api_gateway_resource" "tweet_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "tweet"
}

resource "aws_api_gateway_resource" "transcript_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.email_subresource.id
  path_part   = "transcript"
}

resource "aws_api_gateway_resource" "status_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.email_subresource.id
  path_part   = "status"
}

resource "aws_api_gateway_resource" "presignedurl_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.email_subresource.id
  path_part   = "presignedurl"
}

resource "aws_api_gateway_resource" "attachment_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.email_subresource.id
  path_part   = "attachment"
}

resource "aws_api_gateway_resource" "favourite_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "favourite"
}

resource "aws_api_gateway_resource" "recording_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "recording"
}

resource "aws_api_gateway_resource" "queue_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "queue"
}

resource "aws_api_gateway_resource" "loginlogoutfeedback_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "loginlogoutfeedback"
}

resource "aws_api_gateway_resource" "getallagents_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "getallagents"
}

resource "aws_api_gateway_resource" "retrievesqsdata_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "retrievesqsdata"
}

resource "aws_api_gateway_resource" "loginLogout_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "loginLogout"
}

resource "aws_api_gateway_resource" "metadata_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "metadata"
}


resource "aws_api_gateway_resource" "dashboard_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "dashboard"
}

resource "aws_api_gateway_resource" "routingprofile_queues_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.get_routingprofile_queues_subresource.id
  path_part   = "{routingprofileid}"
}

resource "aws_api_gateway_resource" "dashboard_role_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.dashboard_subresource.id
  path_part   = "{role}"
}

resource "aws_api_gateway_resource" "dashboard_routingprofile_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.dashboard_role_subresource.id
  path_part   = "{routingprofileid}"
}

resource "aws_api_gateway_resource" "aht_dashboard_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.dashboard_subresource.id
  path_part   = "aht"
}

resource "aws_api_gateway_resource" "agentavailability_dashboard_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.dashboard_subresource.id
  path_part   = "agentavailability"
}

resource "aws_api_gateway_resource" "contactStatistics_dashboard_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.dashboard_subresource.id
  path_part   = "contactStatistics"
}


/* ////////////////////////////  WRAP UP AND TAGS //////////////////////////////////////////// */
resource "aws_api_gateway_resource" "main_wrapupandtags_resource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_rest_api.agent_auth_apis.root_resource_id
  path_part   = "wrapupandtags"
}

resource "aws_api_gateway_resource" "getwrapupandtags_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_wrapupandtags_resource.id
  path_part   = "getwrapupandtags"
}

resource "aws_api_gateway_resource" "updatecontactnotes_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_wrapupandtags_resource.id
  path_part   = "updatecontactnotes"
}

resource "aws_api_gateway_resource" "updatecontactwrapupandtags_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_wrapupandtags_resource.id
  path_part   = "updatecontactwrapupandtags"
}


/* /////////////////////////////////////////////// translation /////////////////////////////////////////////////////*/
resource "aws_api_gateway_resource" "translation_resource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_rest_api.agent_auth_apis.root_resource_id
  path_part   = "translation"
}
/* /////////////////////////////////////////////// Cases /////////////////////////////////////////////////////*/
resource "aws_api_gateway_resource" "search_cases_resource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_rest_api.agent_auth_apis.root_resource_id
  path_part   = "searchcases"
}

resource "aws_api_gateway_resource" "get_case_resource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_rest_api.agent_auth_apis.root_resource_id
  path_part   = "cases"
}

resource "aws_api_gateway_resource" "create_case_resource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_rest_api.agent_auth_apis.root_resource_id
  path_part   = "createcase"
}

resource "aws_api_gateway_resource" "update_case_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.get_case_resource.id
  path_part   = "{caseId}"
}

/* /////////////////////////////////////////////// CasesTemplates /////////////////////////////////////////////////////*/
resource "aws_api_gateway_resource" "get_cases_template_list_resource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_rest_api.agent_auth_apis.root_resource_id
  path_part   = "casestemplates"
}

resource "aws_api_gateway_resource" "get_cases_template_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.get_cases_template_list_resource.id
  path_part   = "{templateId}"
}

/* /////////////////////////////////////////////// Permissions Associations /////////////////////////////////////////////////////*/
resource "aws_api_gateway_resource" "permissions_resource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_rest_api.agent_auth_apis.root_resource_id
  path_part   = "permissions"
}

resource "aws_api_gateway_resource" "permissions_associations_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.permissions_resource.id
  path_part   = "associations"
}

/* /////////////////////////////////////////////// TEAMS /////////////////////////////////////////////////////*/
resource "aws_api_gateway_resource" "teams_resource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_rest_api.agent_auth_apis.root_resource_id
  path_part   = "teams"
}
/* /////////////////////////////////////////////// TASK /////////////////////////////////////////////////////*/
resource "aws_api_gateway_resource" "task_resource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_rest_api.agent_auth_apis.root_resource_id
  path_part   = "task"
}
/* /////////////////////////////////////////////// SMS /////////////////////////////////////////////////////*/
resource "aws_api_gateway_resource" "sms_resource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_rest_api.agent_auth_apis.root_resource_id
  path_part   = "sms"
}

resource "aws_api_gateway_resource" "DDI_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.sms_resource.id
  path_part   = "DDI"
}
/* /////////////////////////////////////////////// organization /////////////////////////////////////////////////////*/
resource "aws_api_gateway_resource" "organization_resource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_rest_api.agent_auth_apis.root_resource_id
  path_part   = "organization"
}
/* /////////////////////////////////////////////// masterconfiguration /////////////////////////////////////////////////////*/
resource "aws_api_gateway_resource" "masterconfiguration_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "masterconfiguration"
}
resource "aws_api_gateway_resource" "customerid_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.masterconfiguration_subresource.id
  path_part   = "{customerid}"
}
resource "aws_api_gateway_resource" "master_configuration_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.customerid_subresource.id
  path_part   = "configuration"
}

resource "aws_api_gateway_resource" "twitter_resource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "twitter"
}

resource "aws_api_gateway_resource" "twitter_transcript_resource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.twitter_resource.id
  path_part   = "transcript"
}

resource "aws_api_gateway_resource" "contact_summary_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "contact-summary"
}


resource "aws_api_gateway_resource" "weekly_avg_email_stats_resource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_rest_api.agent_auth_apis.root_resource_id
  path_part   = "avgemailstats"
}

resource "aws_api_gateway_resource" "get_announcements_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "announcements"
}

resource "aws_api_gateway_resource" "evaluation_forms_resource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_rest_api.agent_auth_apis.root_resource_id
  path_part   = "evaluationforms"
}


resource "aws_api_gateway_resource" "remove_agent_avatar_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.setting_subresource.id
  path_part   = "removeavatar"
}

resource "aws_api_gateway_resource" "get_task_templates_list_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_rest_api.agent_auth_apis.root_resource_id
  path_part   = "tasktemplates"
}

resource "aws_api_gateway_resource" "get_task_template_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.get_task_templates_list_subresource.id
  path_part   = "{taskTemplateId}"
}

resource "aws_api_gateway_resource" "save_user_feedback_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_rest_api.agent_auth_apis.root_resource_id
  path_part   = "savefeedback"
}

resource "aws_api_gateway_resource" "get_releases_notes_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_rest_api.agent_auth_apis.root_resource_id
  path_part   = "releasesnotes"
}


resource "aws_api_gateway_resource" "get_connect_emails_list_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_rest_api.agent_auth_apis.root_resource_id
  path_part   = "connectemails"
}

resource "aws_api_gateway_resource" "update_phone_book_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "phonebook"
}

# resource "aws_api_gateway_resource" "delete_phone_book_subresource" {
#   rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
#   parent_id   = aws_api_gateway_resource.main_agent_resource.id
#   path_part   = "phonebook"
# }
########################################  INTERNAL CALL LOGS  ##########################################
resource "aws_api_gateway_resource" "get_internal_call_logs_resource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_rest_api.agent_auth_apis.root_resource_id
  path_part   = "omnicall"
}
resource "aws_api_gateway_resource" "get_internal_call_logs_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.get_internal_call_logs_resource.id
  path_part   = "interactions"
}

resource "aws_api_gateway_resource" "get_internal_call_logs_history_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.get_internal_call_logs_subresource.id
  path_part   = "history"
}

resource "aws_api_gateway_resource" "update_internal_call_status_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.get_internal_call_logs_resource.id
  path_part   = "updatestatus"
}

#######################################  AGENT SCRIPTS  ##########################################

########################################  CRM FORM  ##########################################

resource "aws_api_gateway_resource" "crmform_resource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "crmform"
}

resource "aws_api_gateway_resource" "crmform_list_resource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.crmform_resource.id
  path_part   = "list"
}

resource "aws_api_gateway_resource" "crmformdata_resource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_agent_resource.id
  path_part   = "crmformdata"
}

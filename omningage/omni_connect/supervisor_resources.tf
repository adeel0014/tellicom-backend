resource "aws_api_gateway_resource" "main_supervisor_resource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_rest_api.agent_auth_apis.root_resource_id
  path_part   = "supervisor"
}

resource "aws_api_gateway_resource" "main_evaluations_resource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_rest_api.agent_auth_apis.root_resource_id
  path_part   = "evaluation"
}

resource "aws_api_gateway_resource" "change_agent_status_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_supervisor_resource.id
  path_part   = "changeagentstatus"
}

resource "aws_api_gateway_resource" "get_agents_by_team_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_supervisor_resource.id
  path_part   = "getagentsbyteam"
}

resource "aws_api_gateway_resource" "silent_monitoring_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_supervisor_resource.id
  path_part   = "callInformationSilentMonitering"
}

resource "aws_api_gateway_resource" "transcript_and_recording_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_supervisor_resource.id
  path_part   = "getcalltranscriptandrecording"
}

resource "aws_api_gateway_resource" "supervisor_nps_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_supervisor_resource.id
  path_part   = "getnpsscoresupervisor"
}

resource "aws_api_gateway_resource" "queue_sla_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_supervisor_resource.id
  path_part   = "getqueuesla"
}

resource "aws_api_gateway_resource" "queue_stats_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_supervisor_resource.id
  path_part   = "getqueuestats"
}

resource "aws_api_gateway_resource" "get_wrapup_data_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_supervisor_resource.id
  path_part   = "getwrapupdata"
}

resource "aws_api_gateway_resource" "interactionexplorer_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_supervisor_resource.id
  path_part   = "interactionexplorer"
}

resource "aws_api_gateway_resource" "add_favourite_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.interactionexplorer_subresource.id
  path_part   = "addfavouritefilter"
}

resource "aws_api_gateway_resource" "sentiment_contactid_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.interactionexplorer_subresource.id
  path_part   = "{contactId}"
}

resource "aws_api_gateway_resource" "sentiment_contactid_resource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.sentiment_contactid_subresource.id
  path_part   = "sentiment"
}

resource "aws_api_gateway_resource" "delete_favourite_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.interactionexplorer_subresource.id
  path_part   = "deletefavourite"
}

resource "aws_api_gateway_resource" "get_favouritefilter_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.interactionexplorer_subresource.id
  path_part   = "getfavouritefilter"
}

resource "aws_api_gateway_resource" "metadata_ie_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.interactionexplorer_subresource.id
  path_part   = "metadata"
}

resource "aws_api_gateway_resource" "presignedurl_ie_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.interactionexplorer_subresource.id
  path_part   = "presignedurl"
}

resource "aws_api_gateway_resource" "teammonitoring_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_supervisor_resource.id
  path_part   = "teammonitoring"
}

resource "aws_api_gateway_resource" "getagentcallhistory_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.teammonitoring_subresource.id
  path_part   = "getagentcallhistory"
}

resource "aws_api_gateway_resource" "getagentstatehistory_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.teammonitoring_subresource.id
  path_part   = "getagentstatehistory"
}

resource "aws_api_gateway_resource" "teammonitoring_calls_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.teammonitoring_subresource.id
  path_part   = "calls"
}

resource "aws_api_gateway_resource" "teammonitoring_callsmonitor_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.teammonitoring_calls_subresource.id
  path_part   = "monitor"
}

resource "aws_api_gateway_resource" "teamstatistics_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.teammonitoring_subresource.id
  path_part   = "teamstatistics"
}

resource "aws_api_gateway_resource" "get_agents_avatar_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_supervisor_resource.id
  path_part   = "agents-avatar"
}

resource "aws_api_gateway_resource" "fetchweeklydata_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_supervisor_resource.id
  path_part   = "fetchweeklydata"
}

resource "aws_api_gateway_resource" "agentoccupancy_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_supervisor_resource.id
  path_part   = "agentoccupancy"
}

resource "aws_api_gateway_resource" "supervisor_email_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_supervisor_resource.id
  path_part   = "email"
}

resource "aws_api_gateway_resource" "email_draft_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.supervisor_email_subresource.id
  path_part   = "draft"
}

resource "aws_api_gateway_resource" "sentiment_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_supervisor_resource.id
  path_part   = "sentiment"
}

resource "aws_api_gateway_resource" "wrapupsandtags_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_supervisor_resource.id
  path_part   = "wrapupsandtags"
}

resource "aws_api_gateway_resource" "get_filter_queues_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_supervisor_resource.id
  path_part   = "filterqueue"
}

resource "aws_api_gateway_resource" "supervisor_search_cases_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_supervisor_resource.id
  path_part   = "searchcases"
}

resource "aws_api_gateway_resource" "get_cases_field_options_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_supervisor_resource.id
  path_part   = "casefieldoptions"
}
resource "aws_api_gateway_resource" "get_case_statistics_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_supervisor_resource.id
  path_part   = "casestats"
}

resource "aws_api_gateway_resource" "screen_recording_url_ie_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.interactionexplorer_subresource.id
  path_part   = "screenrecording"
}

resource "aws_api_gateway_resource" "get_chat_stats_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_supervisor_resource.id
  path_part   = "getchatstats"
}


resource "aws_api_gateway_resource" "get_agent_performance_stats_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.teammonitoring_subresource.id
  path_part   = "performancestats"
}

resource "aws_api_gateway_resource" "get_supervisor_routing_profiles_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_supervisor_resource.id
  path_part   = "routingprofiles"
}

resource "aws_api_gateway_resource" "clear_contact_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_supervisor_resource.id
  path_part   = "clearcontact"
}

resource "aws_api_gateway_resource" "evaluation_performance_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_evaluations_resource.id
  path_part   = "performance"
}

resource "aws_api_gateway_resource" "evaluation_performance_highlight_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_evaluations_resource.id
  path_part   = "performancehighlight"
}

resource "aws_api_gateway_resource" "contacts_vs_evaluations_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_evaluations_resource.id
  path_part   = "contactsvsevaluations"
}

resource "aws_api_gateway_resource" "source_comparison_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_evaluations_resource.id
  path_part   = "sourcecomparison"
}

resource "aws_api_gateway_resource" "channel_based_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_evaluations_resource.id
  path_part   = "channelbased"
}

resource "aws_api_gateway_resource" "agent_wise_evaluations_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_evaluations_resource.id
  path_part   = "agentwise"
}

resource "aws_api_gateway_resource" "evaluations_vs_sentiments_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_evaluations_resource.id
  path_part   = "evaluationvssentiment"
}

resource "aws_api_gateway_resource" "contact_wise_evaluations_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_evaluations_resource.id
  path_part   = "contactwise"
}

resource "aws_api_gateway_resource" "evaluation_scorecard_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_evaluations_resource.id
  path_part   = "scorecard"
}

resource "aws_api_gateway_resource" "evaluation_details_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.main_evaluations_resource.id
  path_part   = "{evaluationId}"
}

resource "aws_api_gateway_resource" "get_evaluation_details_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.evaluation_details_subresource.id
  path_part   = "details"
}

resource "aws_api_gateway_resource" "download_transcript_resource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_rest_api.agent_auth_apis.root_resource_id
  path_part   = "transcript"
}

resource "aws_api_gateway_resource" "download_transcript_subresource" {
  rest_api_id = aws_api_gateway_rest_api.agent_auth_apis.id
  parent_id   = aws_api_gateway_resource.download_transcript_resource.id
  path_part   = "download"
}
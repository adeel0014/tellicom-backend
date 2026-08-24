resource "aws_api_gateway_rest_api" "admin_apis" {
  name           = "${var.org}-${var.account}-${var.env}-admin-001"
  api_key_source = "HEADER"
  endpoint_configuration {
    types = ["REGIONAL"]
  }
  put_rest_api_mode = "overwrite"
}
################################################################################################################
resource "aws_api_gateway_resource" "announcement_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "announcement"
}

resource "aws_api_gateway_resource" "permissions_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "permissions"
}

resource "aws_api_gateway_resource" "permissions_associations_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.permissions_resource.id
  path_part   = "associations"
}

resource "aws_api_gateway_resource" "applicationconfigurationsv2_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "applicationconfigurationsv2"
}

resource "aws_api_gateway_resource" "updateapplicationconfigurationsv2_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.applicationconfigurationsv2_resource.id
  path_part   = "update-application-configurations"
}

resource "aws_api_gateway_resource" "sync_connect_data_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "sync-connect-resources"
}

resource "aws_api_gateway_resource" "get_resources_sync_status_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "resources_sync_status"
}

resource "aws_api_gateway_resource" "applicationconfigurations_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "applicationconfigurations"
}

resource "aws_api_gateway_resource" "getapplicationconfigurations_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.applicationconfigurations_resource.id
  path_part   = "getapplicationconfigurations"
}

resource "aws_api_gateway_resource" "updateapplicationconfigurations_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.applicationconfigurations_resource.id
  path_part   = "updateapplicationconfigurations"
}


resource "aws_api_gateway_resource" "emailsettings_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "EmailSettings"
}


resource "aws_api_gateway_resource" "customVariable_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "customVariable"
}

resource "aws_api_gateway_resource" "getvariablelayout_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.customVariable_resource.id
  path_part   = "getvariablelayout"
}

resource "aws_api_gateway_resource" "updatevariablelayout_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.customVariable_resource.id
  path_part   = "updatevariablelayout"
}

resource "aws_api_gateway_resource" "messagetemplate_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "messagetemplate"
}

resource "aws_api_gateway_resource" "organization_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "organization"
}

resource "aws_api_gateway_resource" "organizationddi_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "organizationddi"
}

resource "aws_api_gateway_resource" "organizationemail_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "organizationemail"
}

resource "aws_api_gateway_resource" "organizationfacebook_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "organizationfacebook"
}

resource "aws_api_gateway_resource" "organizationwhatsapp_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "organizationwhatsapp"
}

resource "aws_api_gateway_resource" "phonebook_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "phonebook"
}


resource "aws_api_gateway_resource" "createphonebook_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.phonebook_resource.id
  path_part   = "createphonebook"
}

resource "aws_api_gateway_resource" "getagentdirectory_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.phonebook_resource.id
  path_part   = "getagentdirectory"
}

resource "aws_api_gateway_resource" "updatephonebook_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.phonebook_resource.id
  path_part   = "updatephonebook"
}

resource "aws_api_gateway_resource" "deletephonebook_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.phonebook_resource.id
  path_part   = "deletephonebook"
}


resource "aws_api_gateway_resource" "templatecategory_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "templatecategory"
}

resource "aws_api_gateway_resource" "validatecustomerid_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "validatecustomerid"
}

resource "aws_api_gateway_resource" "wrapupandtags_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "wrapupandtags"
}

resource "aws_api_gateway_resource" "createcategory_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.wrapupandtags_resource.id
  path_part   = "createcategory"
}

resource "aws_api_gateway_resource" "createtag_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.wrapupandtags_resource.id
  path_part   = "createtag"
}

resource "aws_api_gateway_resource" "createwrapup_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.wrapupandtags_resource.id
  path_part   = "createwrapup"
}

resource "aws_api_gateway_resource" "deletecategory_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.wrapupandtags_resource.id
  path_part   = "deletecategory"
}

resource "aws_api_gateway_resource" "deletetag_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.wrapupandtags_resource.id
  path_part   = "deletetag"
}

resource "aws_api_gateway_resource" "deletewrapup_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.wrapupandtags_resource.id
  path_part   = "deletewrapup"
}

resource "aws_api_gateway_resource" "getcategory_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.wrapupandtags_resource.id
  path_part   = "getcategory"
}

resource "aws_api_gateway_resource" "gettag_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.wrapupandtags_resource.id
  path_part   = "gettag"
}

resource "aws_api_gateway_resource" "getwrapup_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.wrapupandtags_resource.id
  path_part   = "getwrapup"
}

resource "aws_api_gateway_resource" "updatecategory_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.wrapupandtags_resource.id
  path_part   = "updatecategory"
}

resource "aws_api_gateway_resource" "updatecategorycodes_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.wrapupandtags_resource.id
  path_part   = "updatecategorycodes"
}

resource "aws_api_gateway_resource" "updatetag_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.wrapupandtags_resource.id
  path_part   = "updatetag"
}

resource "aws_api_gateway_resource" "updatewrapup_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.wrapupandtags_resource.id
  path_part   = "updatewrapup"
}


resource "aws_api_gateway_resource" "password_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "password"
}


resource "aws_api_gateway_resource" "organizationsms_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "organizationsms"
}

resource "aws_api_gateway_resource" "crmfields_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "crmfields"
}

resource "aws_api_gateway_resource" "getauditlogs_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "getauditlogs"
}

resource "aws_api_gateway_resource" "crm_data_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "data"
}

resource "aws_api_gateway_resource" "crm_data_subresource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.crm_data_resource.id
  path_part   = "crm"
}

resource "aws_api_gateway_resource" "admin_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "admin"
}

resource "aws_api_gateway_resource" "admin_dashboard_subresource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.admin_resource.id
  path_part   = "dashboard"
}

resource "aws_api_gateway_resource" "admin_dashboardId_subresource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.admin_dashboard_subresource.id
  path_part   = "{dashboardId}"
}

resource "aws_api_gateway_resource" "admin_routingprofile_subresource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.admin_dashboard_subresource.id
  path_part   = "routingprofile"
}

resource "aws_api_gateway_resource" "admin_dashboardlist_subresource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.admin_dashboard_subresource.id
  path_part   = "dashboardlist"
}

resource "aws_api_gateway_resource" "admin_userrole_subresource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.admin_dashboardlist_subresource.id
  path_part   = "{userrole}"
}

resource "aws_api_gateway_resource" "admin_dashboarddelete_subresource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.admin_dashboard_subresource.id
  path_part   = "delete"
}

resource "aws_api_gateway_resource" "dashboarddelete_subresource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.admin_dashboarddelete_subresource.id
  path_part   = "{dashboardId}"
}
resource "aws_api_gateway_resource" "dashboarddelete_createdBy_subresource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.dashboarddelete_subresource.id
  path_part   = "{createdBy}"
}

resource "aws_api_gateway_resource" "workflowaction_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "workflowaction"
}

resource "aws_api_gateway_resource" "workflowaction_id_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.workflowaction_resource.id
  path_part   = "{id}"
}

resource "aws_api_gateway_resource" "workflow_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "workflow"
}

resource "aws_api_gateway_resource" "workflow_id_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.workflow_resource.id
  path_part   = "{id}"
}

resource "aws_api_gateway_resource" "workflow_id_queue_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.workflow_id_resource.id
  path_part   = "queue"
}

resource "aws_api_gateway_resource" "workflow_id_queue_id_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.workflow_id_queue_resource.id
  path_part   = "{queue-id}"
}

resource "aws_api_gateway_resource" "workflow_queues_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.workflow_resource.id
  path_part   = "queues"
}

resource "aws_api_gateway_resource" "loginLogout_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "loginLogout"
}

resource "aws_api_gateway_resource" "interactionexplorer_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "interactionexplorer"
}

resource "aws_api_gateway_resource" "interactionexplorer_addfavouritefilter_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.interactionexplorer_resource.id
  path_part   = "addfavouritefilter"
}

resource "aws_api_gateway_resource" "interactionexplorer_getfavouritefilter_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.interactionexplorer_resource.id
  path_part   = "getfavouritefilter"
}

resource "aws_api_gateway_resource" "interactionexplorer_presignedurl_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.interactionexplorer_resource.id
  path_part   = "presignedurl"
}

resource "aws_api_gateway_resource" "interactionexplorer_getpresignedurl_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.interactionexplorer_resource.id
  path_part   = "getpresignedurl"
}

resource "aws_api_gateway_resource" "interactionexplorer_metadata_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.interactionexplorer_resource.id
  path_part   = "metadata"
}

resource "aws_api_gateway_resource" "interactionexplorer_deletefavourite_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.interactionexplorer_resource.id
  path_part   = "deletefavourite"
}

resource "aws_api_gateway_resource" "interactionexplorer_getpostcontactsentimentie_resource_id" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.interactionexplorer_resource.id
  path_part   = "{contactId}"
}

resource "aws_api_gateway_resource" "download_transcript_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "transcript"
}

resource "aws_api_gateway_resource" "download_transcript_subresource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.download_transcript_resource.id
  path_part   = "download"
}

resource "aws_api_gateway_resource" "interactionexplorer_getpostcontactsentimentie_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.interactionexplorer_getpostcontactsentimentie_resource_id.id
  path_part   = "sentiment"
}

resource "aws_api_gateway_resource" "getallagents_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "getallagents"
}

resource "aws_api_gateway_resource" "getwrapupandtags_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "getwrapupandtags"
}

resource "aws_api_gateway_resource" "email_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "email"
}

resource "aws_api_gateway_resource" "email_transcript_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.email_resource.id
  path_part   = "transcript"
}

resource "aws_api_gateway_resource" "updatecontactwrapupandtags_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "updatecontactwrapupandtags"
}

resource "aws_api_gateway_resource" "dashboardtabs_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "dashboardtabs"
}

resource "aws_api_gateway_resource" "interactionexplorer_queues_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.interactionexplorer_resource.id
  path_part   = "queues"
}

resource "aws_api_gateway_resource" "interactionexplorer_wrapupsandtags_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.interactionexplorer_resource.id
  path_part   = "wrapupsandtags"
}

resource "aws_api_gateway_resource" "reporting_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "reporting"
}

resource "aws_api_gateway_resource" "agent_efficiency_report_email_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.reporting_resource.id
  path_part   = "agentEfficiencyReportEmail"
}

resource "aws_api_gateway_resource" "email_detail_summary_report_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.reporting_resource.id
  path_part   = "emailDetailSummaryReport"
}

resource "aws_api_gateway_resource" "email_detail_summary_report_activities_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.reporting_resource.id
  path_part   = "emailDetailSummaryReportActivities"
}

resource "aws_api_gateway_resource" "agent_efficiency_report_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.reporting_resource.id
  path_part   = "agentEfficiencyReport"
}

resource "aws_api_gateway_resource" "agent_productivity_report_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.reporting_resource.id
  path_part   = "agentProductivityReport"
}

resource "aws_api_gateway_resource" "agentcallsummaryreport_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.reporting_resource.id
  path_part   = "agentcallsummaryreport"
}

resource "aws_api_gateway_resource" "resolvedEmailReport_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.reporting_resource.id
  path_part   = "resolvedEmailReport"
}

resource "aws_api_gateway_resource" "email_report_queuewise_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.reporting_resource.id
  path_part   = "emailReportQueueWise"
}

resource "aws_api_gateway_resource" "agentconsumptiondetail_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.reporting_resource.id
  path_part   = "agentconsumptiondetail"
}

resource "aws_api_gateway_resource" "agentdetailreport_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.reporting_resource.id
  path_part   = "agentdetailreport"
}

resource "aws_api_gateway_resource" "agentstatedetailreport_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.reporting_resource.id
  path_part   = "agentstatedetailreport"
}

resource "aws_api_gateway_resource" "crmreport_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.reporting_resource.id
  path_part   = "crmreport"
}

resource "aws_api_gateway_resource" "firstcallresolutionreport_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.reporting_resource.id
  path_part   = "firstcallresolutionreport"
}

resource "aws_api_gateway_resource" "getreportingfilters_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.reporting_resource.id
  path_part   = "getreportingfilters"
}

resource "aws_api_gateway_resource" "getcontactwrapups_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.reporting_resource.id
  path_part   = "getcontactwrapups"
}

resource "aws_api_gateway_resource" "contactdetailreport_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.reporting_resource.id
  path_part   = "contactdetailreport"
}

resource "aws_api_gateway_resource" "queuereportswithagentmetrics_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.reporting_resource.id
  path_part   = "queuereportswithagentmetrics"
}

resource "aws_api_gateway_resource" "queuereportswithcontactmetrics_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.reporting_resource.id
  path_part   = "queuereportswithcontactmetrics"
}

resource "aws_api_gateway_resource" "tagcomparison_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.reporting_resource.id
  path_part   = "tagcomparison"
}

resource "aws_api_gateway_resource" "tagdetailreport_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.reporting_resource.id
  path_part   = "tagdetailreport"
}

resource "aws_api_gateway_resource" "unresolvedEmailReport_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.reporting_resource.id
  path_part   = "unresolvedEmailReport"
}

resource "aws_api_gateway_resource" "getcontactsbytagid_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.tagdetailreport_resource.id
  path_part   = "getcontactsbytagid"
}

resource "aws_api_gateway_resource" "wrapupcomparison_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.reporting_resource.id
  path_part   = "wrapupcomparison"
}

resource "aws_api_gateway_resource" "wrapupdetailreport_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.reporting_resource.id
  path_part   = "wrapupdetailreport"
}

resource "aws_api_gateway_resource" "loginlogoutreport_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.reporting_resource.id
  path_part   = "loginlogoutreport"
}

resource "aws_api_gateway_resource" "recordingdeletionreport_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.reporting_resource.id
  path_part   = "recordingdeletionreport"
}

resource "aws_api_gateway_resource" "agentfeedbackreport_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.reporting_resource.id
  path_part   = "agentfeedbackreport"
}

resource "aws_api_gateway_resource" "slareport_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.reporting_resource.id
  path_part   = "slareport"
}

resource "aws_api_gateway_resource" "abandonedCallDetailReport_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.reporting_resource.id
  path_part   = "abandonedCallDetailReport"
}

resource "aws_api_gateway_resource" "taskReport_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.reporting_resource.id
  path_part   = "taskReport"
}

resource "aws_api_gateway_resource" "scheduleCallbackReport_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.reporting_resource.id
  path_part   = "scheduleCallbackReport"
}

resource "aws_api_gateway_resource" "outboundCallingReport_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.reporting_resource.id
  path_part   = "outboundCallingReport"
}

resource "aws_api_gateway_resource" "getoutboundsmsreport_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.reporting_resource.id
  path_part   = "getoutboundsmsreport"
}

resource "aws_api_gateway_resource" "contactdetailsummary_subresource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.contactdetailreport_resource.id
  path_part   = "contactdetailsummary"
}

resource "aws_api_gateway_resource" "abandonedcontactratereport_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.reporting_resource.id
  path_part   = "abandonedcontactratereport"
}

resource "aws_api_gateway_resource" "queuemetricsummaryreport_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.reporting_resource.id
  path_part   = "queuemetricsummaryreport"
}

resource "aws_api_gateway_resource" "profilemapping_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "proifle-mappings"
}

resource "aws_api_gateway_resource" "syncQueue_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "queues"
}

resource "aws_api_gateway_resource" "syncQueue_subresource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.syncQueue_resource.id
  path_part   = "syncQueues"
}

resource "aws_api_gateway_resource" "syncQueuehop_subresource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.syncQueue_resource.id
  path_part   = "getQueueOperationHours"
}

resource "aws_api_gateway_resource" "configurations_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "configurations"
}

resource "aws_api_gateway_resource" "forwardedemails_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.configurations_resource.id
  path_part   = "forwarded-emails"
}

resource "aws_api_gateway_resource" "forwardedemails_subresource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.forwardedemails_resource.id
  path_part   = "{id}"
}


resource "aws_api_gateway_resource" "social_media_config_subresource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.configurations_resource.id
  path_part   = "social-media"
}

resource "aws_api_gateway_resource" "social_media_channel_config_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.social_media_config_subresource.id
  path_part   = "{channel}"
}

resource "aws_api_gateway_resource" "social_media_channelId_config_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.social_media_channel_config_resource.id
  path_part   = "{id}"
}

resource "aws_api_gateway_resource" "routingprofle_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "routingprofiles"
}

resource "aws_api_gateway_resource" "twitter_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "twitter"
}

resource "aws_api_gateway_resource" "twitter_transcript_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.twitter_resource.id
  path_part   = "transcript"
}

resource "aws_api_gateway_resource" "get_screen_recording_url_ie_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.interactionexplorer_resource.id
  path_part   = "screenrecording"
}

resource "aws_api_gateway_resource" "adminusers" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "adminusers"         
}

resource "aws_api_gateway_resource" "adminusers_v2_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.adminusers.id
  path_part   = "v2"
}

resource "aws_api_gateway_resource" "adminusers_v2_id_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.adminusers_v2_resource.id
  path_part   = "{id}"
}

resource "aws_api_gateway_resource" "adminusers_v2_status_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.adminusers_v2_resource.id
  path_part   = "status"
}

resource "aws_api_gateway_resource" "adminusers_v2_permissions_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.adminusers_v2_resource.id
  path_part   = "permissions"
}


# CRM Form Resources
resource "aws_api_gateway_resource" "crmform_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "crmform"
}

resource "aws_api_gateway_resource" "crmform_list_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.crmform_resource.id
  path_part   = "list"
}

resource "aws_api_gateway_resource" "crmform_status_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.crmform_resource.id
  path_part   = "status"
}

resource "aws_api_gateway_resource" "crmform_queues_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.crmform_resource.id
  path_part   = "queues"
}

resource "aws_api_gateway_resource" "crmform_queues_usage_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.crmform_queues_resource.id
  path_part   = "usage"
}
resource "aws_api_gateway_resource" "crmform_data_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.crmform_resource.id
  path_part   = "data"
}

# Internal Call Logs - omnicall/interactions/history
resource "aws_api_gateway_resource" "admin_omnicall_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "omnicall"
}

resource "aws_api_gateway_resource" "admin_omnicall_interactions_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.admin_omnicall_resource.id
  path_part   = "interactions"
}

resource "aws_api_gateway_resource" "admin_omnicall_interactions_history_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.admin_omnicall_interactions_resource.id
  path_part   = "history"
}

 
resource "aws_api_gateway_resource" "roles_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.admin_resource.id
  path_part   = "roles"
}

resource "aws_api_gateway_resource" "roles_seed_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.roles_resource.id
  path_part   = "seedadminusers"
}


resource "aws_api_gateway_resource" "admin_permissions_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.admin_resource.id
  path_part   = "permissions"
}

resource "aws_api_gateway_resource" "roles_id_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.roles_resource.id
  path_part   = "{id}"
}

resource "aws_api_gateway_resource" "roles_id_permissions_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_resource.roles_id_resource.id
  path_part   = "permissions"
}

resource "aws_api_gateway_resource" "save_auditlogs_resource" {
  rest_api_id = aws_api_gateway_rest_api.admin_apis.id
  parent_id   = aws_api_gateway_rest_api.admin_apis.root_resource_id
  path_part   = "saveauditlogs"
}
data "aws_ssm_parameter" "omni_config" {
  name = "/omningage/${var.env}/config"
}

data "aws_ssm_parameter" "omni_config2" {
  name = "/omningage/${var.env}/config2"
}

resource "aws_ssm_parameter" "existing_parameters" {
  name        = data.aws_ssm_parameter.omni_config.name
  description = "Updated parameter values"

  type = "String"
  value = jsonencode(merge(
    jsondecode(data.aws_ssm_parameter.omni_config.value),
    {
      "AGENT_API_URL" : var.agent_api_url,
      "AGENT_API_URL_CUSTOM" : "https://${var.custom_agent_api_url}"
      "THIRD_PARTY_URL" : var.third_party_url,
      "THIRD_PARTY_URL_CUSTOM" : "https://${var.custom_third_party_url}"
      "WS_URL" : var.ws_url,
      "WS_URL_CUSTOM" : "wss://${var.custom_ws_url}"
      "MASTER_APP_URL" : "${var.master_app_url}/omningage",
      "MASTER_APP_URL_CUSTOM" : "https://${var.custom_master_app_url}/omningage"
      "AGENT_STATE_ON_LOGIN" : "Not Ready"
      "DEFAULT_LANGUAGE" : "en",
      "LANGUAGES" : "en:English,es:Spanish,nl:Dutch,fr:French,de:German",
      "AGENT_STAT_WIDGET_DELAY" : 15,
      "QUEUE_SLA_WIDGET_DELAY" : 15,
      "WRAPUP_TOPICALIZATION_DELAY" : 15,
      "VISUAL_QUEUE_STATS_WIDGET_DELAY" : 15,
      "SUPERVISOR_TEAM_MONITORING_API_DELAY" : 15,
      "OMNINGAGE_LOGO" : "omningage_logo.svg",
      "ENV" : var.env,
      "SUPPORT_EMAIL" : "icommunix27@gmail.com",
      "TESTING_UTILITY_URL" : "https://tools.connect.aws/endpoint-test/"
      "MOEDOMAINLINK" : "${var.moe_domain_link}",
      "VERSION" : "V2.8.1",
      "ADMIN_API_URL" : "${var.admin_api_url}/",
      "ADMIN_API_URL_CUSTOM" : "https://${var.custom_admin_api_url}/"
      "API_URL_IE" : "${var.admin_api_url}/",
      "API_URL_IE_CUSTOM" : "https://${var.custom_admin_api_url}/",
      "FCR_HOURS" : 48,
      "FCR_WRAPUPS" : false,
      "IQ_WS_URL" : var.iq_ws_url,
      "IQ_WS_URL_CUSTOM" : "wss://${var.custom_iq_ws_url}"
    }
  ))
  overwrite = true
}
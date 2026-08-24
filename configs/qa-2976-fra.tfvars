subnet_for_lambda = ["subnet-0d7dc3f0d1db87570", "subnet-0744dc8d48c1ac5da", "subnet-0f5b1c8638c3c9977"]
sg_for_lambda     = ["sg-0fb1046e55cb7a9ee"]
lambda_role_arn   = "arn:aws:iam::029329232976:role/om-saas-2976-fra-qa-omni-iam-role"

ws_api_acm_arn   = "arn:aws:acm:eu-central-1:029329232976:certificate/490bec01-3328-484a-a5e3-61f95ce34434"
rest_api_acm_arn = "arn:aws:acm:us-east-1:029329232976:certificate/4b561766-bcd4-41e7-91bd-c92f0d98b631"
moe_domain_link  = "https://d3fe77lntdgjyx.cloudfront.net"

# Custom Domains for API GW
custom_agent_api_url   = "omni-qa-api.omningage.click"
custom_third_party_url = "omni-qa-api-third-party.omningage.click"
custom_ws_url          = "omni-qa-api-agent-ws.omningage.click"
custom_master_app_url  = "omni-qa-api-master-config.omningage.click"
custom_admin_api_url   = "omni-qa-api-admin.omningage.click"
custom_iq_ws_url       = "omni-qa-api-iq-ws.omningage.click"


org                       = "om-saas"
account                   = "2976-fra"
env                       = "qa"
omni_chat_table_name      = "OmniChat"
release_version           = "v4.1.0"
terraform_provider_region = "eu-central-1"
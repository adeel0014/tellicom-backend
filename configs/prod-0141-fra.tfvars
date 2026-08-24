# Config for Ascensos Prod

subnet_for_lambda = ["subnet-0567f0fe6de90828b", "subnet-081b1ad8b1ac0bb7a"]
sg_for_lambda     = ["sg-0d0c2c44f310b1ad5"]
lambda_role_arn   = "arn:aws:iam::760732010141:role/om-saas-0141-fra-prod-omni-iam-role"

ws_api_acm_arn   = ""
rest_api_acm_arn = ""
moe_domain_link  = "https://d3fe77lntdgjyx.cloudfront.net"

# Custom Domains for API GW
custom_agent_api_url   = "om-api-0141.omningageaws.cloud"
custom_third_party_url = "om-api-0141-third-party.omningageaws.cloud"
custom_ws_url          = "om-api-0141-agent-ws.omningageaws.cloud"
custom_master_app_url  = "om-api-0141-master-config.omningageaws.cloud"
custom_admin_api_url   = "om-api-0141-admin.omningageaws.cloud"
custom_iq_ws_url       = "om-api-0141-iq-ws.omningageaws.cloud"


org                       = "om-saas"
account                   = "0141-fra"
env                       = "prod"
omni_chat_table_name      = "OmniChat"
release_version           = "v4.0.0"
terraform_provider_region = "eu-central-1"
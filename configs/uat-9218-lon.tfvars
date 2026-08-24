subnet_for_lambda = ["subnet-06f5bef5c6cab9794", "subnet-00d90fd771d1f2039"]
sg_for_lambda     = ["sg-0ef187a9fce239023"]
lambda_role_arn   = "arn:aws:iam::162121119218:role/om-saas-9218-lon-uat-omni-iam-role"

ws_api_acm_arn   = "arn:aws:acm:eu-west-2:162121119218:certificate/156adca2-5327-4161-a892-db4466e4699c"
rest_api_acm_arn = "arn:aws:acm:us-east-1:162121119218:certificate/522b7f84-6f51-4c0b-89ef-50069eefa495"
moe_domain_link  = "https://d3fe77lntdgjyx.cloudfront.net"

# Custom Domains for API GW
custom_agent_api_url   = "uat-api.omningageaws.com"
custom_third_party_url = "uat-api-third-party.omningageaws.com"
custom_ws_url          = "uat-api-agent-ws.omningageaws.com"
custom_master_app_url  = "uat-api-master-config.omningageaws.com"
custom_admin_api_url   = "uat-api-admin.omningageaws.com"
custom_iq_ws_url       = "uat-api-iq-ws.omningageaws.com"


org                       = "om-saas"
account                   = "9218-lon"
env                       = "uat"
omni_chat_table_name      = "OmniChat"
release_version           = "v4.0.0"
terraform_provider_region = "eu-west-2"
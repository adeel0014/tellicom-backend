subnet_for_lambda = ["subnet-078e3d7a2431b1b6f", "subnet-04d1ed4a0d7a74387", "subnet-0af21a0c7c90cb3ae"]
sg_for_lambda     = ["sg-077aefc78182a053e"]
lambda_role_arn   = "arn:aws:iam::162121119218:role/om-saas-9218-vir-uat-omni-iam-role"

ws_api_acm_arn   = "arn:aws:acm:us-east-1:162121119218:certificate/1c553d3d-749e-4205-a8a5-940407ae7d4e"
rest_api_acm_arn = "arn:aws:acm:us-east-1:162121119218:certificate/1c553d3d-749e-4205-a8a5-940407ae7d4e"
moe_domain_link  = "https://d3fe77lntdgjyx.cloudfront.net"

# Custom Domains for API GW
custom_agent_api_url   = "omni-uat-api.omningageaws.cloud"
custom_third_party_url = "omni-uat-api-third-party.omningageaws.cloud"
custom_ws_url          = "omni-uat-api-agent-ws.omningageaws.cloud"
custom_master_app_url  = "omni-uat-api-master-config.omningageaws.cloud"
custom_admin_api_url   = "omni-uat-api-admin.omningageaws.cloud"
custom_iq_ws_url       = "omni-uat-api-iq-ws.omningageaws.cloud"


org                       = "om-saas"
account                   = "9218-vir"
env                       = "uat"
omni_chat_table_name      = "OmniChat"
release_version           = "v4.0.0"
terraform_provider_region = "us-east-1"
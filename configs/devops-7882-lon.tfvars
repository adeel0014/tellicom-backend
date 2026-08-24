subnet_for_lambda = ["subnet-043a17a043d8a8e4e", "subnet-02815ad6736cc6849", "subnet-027424ff08f9dcd64"]
sg_for_lambda     = ["sg-0e32c329acb789d20"]
lambda_role_arn   = "arn:aws:iam::040227297882:role/om-saas-7882-lon-devops-omni-iam-role"

ws_api_acm_arn   = "arn:aws:acm:eu-west-2:040227297882:certificate/21106622-c158-4dfe-8c5d-7e2c629646f3"
rest_api_acm_arn = "arn:aws:acm:us-east-1:040227297882:certificate/920360c0-1b1d-4618-bfeb-e9a01ac0d846"
moe_domain_link  = "https://d3fe77lntdgjyx.cloudfront.net"

# Custom Domains for API GW
custom_agent_api_url   = "devops-api.omningageaws.cloud"
custom_third_party_url = "devops-api-third-party.omningageaws.cloud"
custom_ws_url          = "devops-api-agent-ws.omningageaws.cloud"
custom_master_app_url  = "devops-api-master-config.omningageaws.cloud"
custom_admin_api_url   = "devops-api-admin.omningageaws.cloud"
custom_iq_ws_url       = "devops-api-iq-ws.omningageaws.cloud"


org                       = "om-saas"
account                   = "7882-lon"
env                       = "devops"
omni_chat_table_name      = "OmniChat"
release_version           = "v4.0.0"
terraform_provider_region = "eu-west-2"
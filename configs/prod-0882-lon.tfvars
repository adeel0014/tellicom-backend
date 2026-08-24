# Config for CFL Prod

subnet_for_lambda = ["subnet-0f13a60bf23f1b15f", "subnet-03695e01330ae2140"]
sg_for_lambda     = ["sg-0a4c39604174db4dd"]
lambda_role_arn   = "arn:aws:iam::872793020882:role/om-saas-0882-lon-prod-omni-iam-role"

ws_api_acm_arn   = "arn:aws:acm:eu-west-2:872793020882:certificate/bd8a457d-ddb6-4633-b820-3714c45eab33"
rest_api_acm_arn = "arn:aws:acm:us-east-1:872793020882:certificate/dd671402-36db-47fa-b96f-3606ac36227c"
moe_domain_link  = "https://d3fe77lntdgjyx.cloudfront.net"

# Custom Domains for API GW
custom_agent_api_url   = "cfl-prod-api.omningageaws.com"
custom_third_party_url = "cfl-prod-api-third-party.omningageaws.com"
custom_ws_url          = "cfl-prod-api-agent-ws.omningageaws.com"
custom_master_app_url  = "cfl-prod-api-master-config.omningageaws.com"
custom_admin_api_url   = "cfl-prod-api-admin.omningageaws.com"
custom_iq_ws_url       = "cfl-prod-api-iq-ws.omningageaws.com"


org                       = "om-saas"
account                   = "0882-lon"
env                       = "prod"
omni_chat_table_name      = "OmniChat"
release_version           = "v4.0.0"
terraform_provider_region = "eu-west-2"
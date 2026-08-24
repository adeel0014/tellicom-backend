# Config for Dialect Prod

subnet_for_lambda = ["subnet-0802b8254df99a09f", "subnet-0db65597b68376cc3"]
sg_for_lambda     = ["sg-056bf53a92627430e"]
lambda_role_arn   = "arn:aws:iam::872793020882:role/om-saas-0882-fra-prod-omni-iam-role"

ws_api_acm_arn   = "arn:aws:acm:eu-central-1:872793020882:certificate/4f62de16-8057-49cb-b6e5-990f7490d282"
rest_api_acm_arn = "arn:aws:acm:us-east-1:872793020882:certificate/c5930aa2-f1e3-483b-bb4c-c2c30d0a0112"
moe_domain_link  = "https://d3fe77lntdgjyx.cloudfront.net"

# Custom Domains for API GW
custom_agent_api_url   = "om-api-0882-fra.omningageaws.cloud"
custom_third_party_url = "om-api-0882-fra-third-party.omningageaws.cloud"
custom_ws_url          = "om-api-0882-fra-agent-ws.omningageaws.cloud"
custom_master_app_url  = "om-api-0882-fra-master-config.omningageaws.cloud"
custom_admin_api_url   = "om-api-0882-fra-admin.omningageaws.cloud"
custom_iq_ws_url       = "om-api-0882-fra-iq-ws.omningageaws.cloud"


org                       = "om-saas"
account                   = "0882-fra"
env                       = "prod"
omni_chat_table_name      = "OmniChat"
release_version           = "v4.0.0"
terraform_provider_region = "eu-central-1"
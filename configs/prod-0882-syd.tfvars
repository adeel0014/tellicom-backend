# Config for MOE / Boomerang / Digital-Island Prod

subnet_for_lambda = ["subnet-04f81392ddabd371c", "subnet-0c52a9505b96b4818"]
sg_for_lambda     = ["sg-0ef54c3452b32a6df"]
lambda_role_arn   = "arn:aws:iam::872793020882:role/om-saas-0882-syd-prod-omni-iam-role"

ws_api_acm_arn   = "arn:aws:acm:ap-southeast-2:872793020882:certificate/0b8d15cd-3e3f-4b15-a2e5-59da44599638"
rest_api_acm_arn = "arn:aws:acm:us-east-1:872793020882:certificate/7aa82681-51d8-4ba9-aeb3-c8e87561f505"
moe_domain_link  = "https://d2ku6onvzp9o47.cloudfront.net"

# Custom Domains for API GW
custom_agent_api_url   = "om-api-0882.omningageaws.com"
custom_third_party_url = "om-api-0882-third-party.omningageaws.com"
custom_ws_url          = "om-api-0882-agent-ws.omningageaws.com"
custom_master_app_url  = "om-api-0882-master-config.omningageaws.com"
custom_admin_api_url   = "om-api-0882-admin.omningageaws.com"
custom_iq_ws_url       = "om-api-0882-iq-ws.omningageaws.com"


org                       = "om-saas"
account                   = "0882-syd"
env                       = "prod"
omni_chat_table_name      = "OmniChat"
release_version           = "v4.0.0"
terraform_provider_region = "ap-southeast-2" 
subnet_for_lambda = ["subnet-099c56c930ae96882", "subnet-0756f55431c953303", "subnet-0c22f29f7db9f910d"]
sg_for_lambda     = ["sg-0165e552fc9bf7096"]
lambda_role_arn   = "arn:aws:iam::471112843748:role/om-saas-3748-lon-sandbox-omni-iam-role"

ws_api_acm_arn   = "arn:aws:acm:eu-west-2:471112843748:certificate/a6134a02-a5af-4d21-ad76-248552136896"
rest_api_acm_arn = "arn:aws:acm:us-east-1:471112843748:certificate/f398357b-7c8a-43d7-a129-0af472f6bd2b"
moe_domain_link  = "https://d3fe77lntdgjyx.cloudfront.net"

# Custom Domains for API GW
custom_agent_api_url   = "sandbox-api.omningageaws.cloud"
custom_third_party_url = "sandbox-api-third-party.omningageaws.cloud"
custom_ws_url          = "sandbox-api-agent-ws.omningageaws.cloud"
custom_master_app_url  = "sandbox-api-master-config.omningageaws.cloud"
custom_admin_api_url   = "sandbox-api-admin.omningageaws.cloud"
custom_iq_ws_url       = "sandbox-api-iq-ws.omningageaws.cloud"

org                       = "om-saas"
account                   = "3748-lon"
env                       = "sandbox"
omni_chat_table_name      = "OmniChat"
release_version           = "v3.5.0"
terraform_provider_region = "eu-west-2"


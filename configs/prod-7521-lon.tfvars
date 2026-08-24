# Config for betfred/NSH Prod

subnet_for_lambda = ["subnet-05d051e1202592efd", "subnet-09b96627185d78c1c"]
sg_for_lambda     = ["sg-0a69cdce363714ecd"]
lambda_role_arn   = "arn:aws:iam::370276317521:role/om-saas-7521-lon-prod-omni-iam-role"

ws_api_acm_arn   = "arn:aws:acm:eu-west-2:370276317521:certificate/21faf680-30bc-40c3-a7a1-485597a94544"
rest_api_acm_arn = "arn:aws:acm:us-east-1:370276317521:certificate/adaddcbc-0eac-4fdc-8933-9f19b05f372f"
moe_domain_link  = "https://d3fe77lntdgjyx.cloudfront.net"

# Custom Domains for API GW
custom_agent_api_url   = "om-api-7521.omningageaws.cloud"
custom_third_party_url = "om-api-7521-third-party.omningageaws.cloud"
custom_ws_url          = "om-api-7521-agent-ws.omningageaws.cloud"
custom_master_app_url  = "om-api-7521-master-config.omningageaws.cloud"
custom_admin_api_url   = "om-api-7521-admin.omningageaws.cloud"
custom_iq_ws_url       = "om-api-7521-iq-ws.omningageaws.cloud"


org                       = "om-saas"
account                   = "7521-lon"
env                       = "prod"
omni_chat_table_name      = "OmniChat"
release_version           = "v4.0.0"
terraform_provider_region = "eu-west-2"
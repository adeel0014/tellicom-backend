# Config for Ascensos Dev

subnet_for_lambda = ["subnet-0d5669b6870f765b5", "subnet-01ff15917d34d489f"]
sg_for_lambda     = ["sg-0f0256b0a3ef912e8"]
lambda_role_arn   = "arn:aws:iam::139157190555:role/om-saas-0555-fra-dev-omni-iam-role"

ws_api_acm_arn   = "arn:aws:acm:eu-central-1:139157190555:certificate/d8f762fb-90e1-4ad8-b913-05e725d3a0dd"
rest_api_acm_arn = "arn:aws:acm:us-east-1:139157190555:certificate/918a3d57-037f-4d9b-a524-c60e3ea2dc35"
moe_domain_link  = "https://d3fe77lntdgjyx.cloudfront.net"

# Custom Domains for API GW
custom_agent_api_url   = "om-api-0555.omningageaws.cloud"
custom_third_party_url = "om-api-0555-third-party.omningageaws.cloud"
custom_ws_url          = "om-api-0555-agent-ws.omningageaws.cloud"
custom_master_app_url  = "om-api-0555-master-config.omningageaws.cloud"
custom_admin_api_url   = "om-api-0555-admin.omningageaws.cloud"
custom_iq_ws_url       = "om-api-0555-iq-ws.omningageaws.cloud"


org                       = "om-saas"
account                   = "0555-fra"
env                       = "dev"
omni_chat_table_name      = "OmniChat"
release_version           = "v4.1.0"
terraform_provider_region = "eu-central-1"
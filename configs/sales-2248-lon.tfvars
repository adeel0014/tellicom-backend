subnet_for_lambda = ["subnet-0e6ab50bc015c0537", "subnet-00f2e7ef58b19bcfb", "subnet-02b86dc98e0eb105f"]
sg_for_lambda     = ["sg-0f5f18b3c2c66167c"]
lambda_role_arn   = "arn:aws:iam::250992902248:role/om-saas-2248-lon-sales-omni-iam-role"

ws_api_acm_arn   = "arn:aws:acm:eu-west-2:250992902248:certificate/273be648-e3ef-42c5-a252-e4728a1d471b"
rest_api_acm_arn = "arn:aws:acm:us-east-1:250992902248:certificate/c61a8917-0aa5-4daf-91ee-4fe7d0dae2e2"
moe_domain_link  = "https://d3fe77lntdgjyx.cloudfront.net"

# Custom Domains for API GW
custom_agent_api_url   = "sales-api.omningageaws.cloud"
custom_third_party_url = "sales-api-third-party.omningageaws.cloud"
custom_ws_url          = "sales-api-agent-ws.omningageaws.cloud"
custom_master_app_url  = "sales-api-master-config.omningageaws.cloud"
custom_admin_api_url   = "sales-api-admin.omningageaws.cloud"
custom_iq_ws_url       = "sales-api-iq-ws.omningageaws.cloud"


org                       = "om-saas"
account                   = "2248-lon"
env                       = "sales"
omni_chat_table_name      = "OmniChat"
release_version           = "v4.0.0"
terraform_provider_region = "eu-west-2"
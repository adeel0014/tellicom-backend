subnet_for_lambda = ["subnet-08fcfc23ab84dd1a7", "subnet-0dee0e18cb84d9b88", "subnet-0776ff49e01ec6a53"]
sg_for_lambda     = ["sg-074d9d20d1528a008"]

lambda_role_arn = "arn:aws:iam::066822256448:role/om-saas-6448-fra-dev-omni-iam-role"

ws_api_acm_arn   = "arn:aws:acm:eu-central-1:066822256448:certificate/21a8aa40-a3db-4712-9799-11b22c2e4f5b"
rest_api_acm_arn = "arn:aws:acm:us-east-1:066822256448:certificate/431e96ae-9a3e-490b-88da-b518f71c1d43"

moe_domain_link = "https://localhost:8080"

# Custom Domains for API GW
custom_admin_api_url   = "omni-dev-api-admin.omningage.click"
custom_agent_api_url   = "omni-dev-api.omningage.click"
custom_ws_url          = "omni-dev-api-ws.omningage.click"
custom_iq_ws_url       = "omni-dev-api-iq-ws.omningage.click"
custom_master_app_url  = "omni-dev-api-master-config.omningage.click"
custom_third_party_url = "omni-dev-api-third-party.omningage.click"

org                       = "om-saas"
account                   = "6448-fra"
env                       = "dev"
omni_chat_table_name      = "OmniChat"
release_version           = "v4.1.0"
terraform_provider_region = "eu-central-1"


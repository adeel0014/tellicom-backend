subnet_for_lambda = ["subnet-0aebc0b29e40a6296", "subnet-08160ede6ac8f67dd", "subnet-0dda67b2e09c7faf5"]
sg_for_lambda     = ["sg-0a4c9f6508ca96e58"]

lambda_role_arn = "arn:aws:iam::066822256448:role/om-saas-6448-vir-dev-omni-iam-role"

ws_api_acm_arn   = "arn:aws:acm:us-east-1:066822256448:certificate/84fda214-8264-41f3-851f-1238d1c1972c"
rest_api_acm_arn = "arn:aws:acm:us-east-1:066822256448:certificate/84fda214-8264-41f3-851f-1238d1c1972c"

moe_domain_link = "https://localhost:8080"

# Custom Domains for API GW
custom_admin_api_url   = "om-api-6448-vir-admin.omningage.click"
custom_agent_api_url   = "om-api-6448-vir.omningage.click"
custom_ws_url          = "om-api-6448-vir-ws.omningage.click"
custom_iq_ws_url       = "om-api-6448-vir-iq-ws.omningage.click"
custom_master_app_url  = "om-api-6448-vir-master-config.omningage.click"
custom_third_party_url = "om-api-6448-vir-third-party.omningage.click"

org                       = "om-saas"
account                   = "6448-vir"
env                       = "dev"
omni_chat_table_name      = "OmniChat"
release_version           = "v4.1.0"
terraform_provider_region = "us-east-1"
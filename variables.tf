variable "function_name" {
  description = "Name of the Lambda function"
  default     = ""
}

variable "repository_name" {
  description = "ECR repository URL for Lambda image"
  default     = ""
}

variable "image_tag" {
  description = "Name of the IAM role for Lambda function"
  default     = ""
}

variable "lambda_role_arn" {
  description = "Name of the IAM role for Lambda function"
  default     = ""
}

# Other variables for the Lambda function

variable "subnet_for_lambda" {
  type        = list(string)
  description = "ID of subnet"
}

variable "moe_domain_link" {
  description = "moe_domain_link"
  type        = string
}

variable "ws_api_acm_arn" {
  type        = string
  description = "ws_api_acm_arn"
}

variable "sg_for_lambda" {
  type        = list(string)
  description = "ID of Security Group"
}

variable "org" {
  description = "The name of the project i.e ris"
  type        = string
}

variable "release_version" {
  description = "release version"
  type        = string
}

variable "account" {
  description = "The name of the customer i.e b2c"
  type        = string
}

variable "omni_chat_table_name" {
  description = "The name of the omni chat table"
  type        = string
}

variable "env" {
  description = "The name of the customer i.e dev"
  type        = string
}

variable "create_route_response" {
  type    = bool
  default = false
}

variable "api_gateway_integration_type" {
  type    = string
  default = "AWS_PROXY"
}

variable "lambda_timeout" {
  description = "The name of the customer i.e b2c"
  type        = number
  default     = 10
}

variable "maximum_retry_attempts" {
  description = "The name of the customer i.e b2c"
  type        = number
  default     = 2
}
variable "terraform_provider_region" {
  description = "Region for terraform provider"
  type        = string
}

variable "rest_api_acm_arn" {
  description = "arn of ssl certificate for ws api"
  default     = ""
}

variable "custom_agent_api_url" {
  description = "The name of the customer i.e dev"
  type        = string
}

variable "custom_third_party_url" {
  description = "The name of the customer i.e dev"
  type        = string
}

variable "custom_ws_url" {
  description = "The name of the customer i.e dev"
  type        = string
}

variable "custom_iq_ws_url" {
  description = "The name of the customer i.e dev"
  type        = string
}

variable "custom_admin_api_url" {
  description = "The name of the customer i.e dev"
  type        = string
}

variable "custom_master_app_url" {
  description = "The name of the customer i.e dev"
  type        = string
}
variable "release_version" {
  description = "release version"
  type        = string
}

# Other variables for the Lambda function

variable "subnet_for_lambda" {
  type        = list(string)
  description = "ID of subnet"
}

variable "sg_for_lambda" {
  type        = list(string)
  description = "ID of Security Group"
}

variable "lambda_timeout" {
  description = "The name of the customer i.e b2c"
  type        = number
  default     = 10
}

variable "org" {
  description = "The name of the project i.e ris"
  type        = string
}

variable "account" {
  description = "The name of the customer i.e b2c"
  type        = string
}

variable "env" {
  description = "The name of the customer i.e dev"
  type        = string
}

variable "agent_api_gateway_authorizer" {
  description = "api_gateway_authorizer"
  type        = string
}

variable "agent_api_gateway_execution_arn" {
  description = "api_gateway_execution_arn"
  type        = string
}

variable "agent_rest_api_id" {
  description = "rest_api_id"
  type        = string
}

variable "agent_api_gateway_root_resource_id" {
  description = "api_gateway_root_resource_id"
  type        = string
}

variable "lambda_role_arn" {
  description = "Name of the IAM role for Lambda function"
  default     = ""
}

variable "admin_api_gateway_authorizer" {
  description = "admin_api_gateway_authorizer"
  type        = string
}

variable "admin_api_gateway_execution_arn" {
  description = "admin_api_gateway_execution_arn"
  type        = string
}

variable "admin_rest_api_id" {
  description = "admin_rest_api_id"
  type        = string
}

variable "admin_api_gateway_root_resource_id" {
  description = "admin_api_gateway_root_resource_id"
  type        = string
}

variable "elasticache_endpoint" {
  description = "elasticache_endpoint"
  type        = string
}

variable "process_token_consumption_sqs_name" {
  description = "process_token_consumption_sqs_name"
  type        = string
}

variable "process_token_consumption_sqs_url" {
  description = "process_token_consumption_sqs_url"
  type        = string
}
variable "upload_file_to_gemini_file_store_sqs_url" {
  description = "upload_file_to_gemini_file_store_sqs_url"
  type        = string
}
variable "upload_file_to_gemini_file_store_sqs_name" {
  description = "upload_file_to_gemini_file_store_sqs_url"
  type        = string
}
variable "delete_file_from_gemini_file_store_sqs_url" {
  description = "delete_file_from_gemini_file_store_sqs_url"
  type        = string
}
variable "delete_file_from_gemini_file_store_sqs_name" {
  description = "delete_file_from_gemini_file_store_sqs_url"
  type        = string
}
variable "ai_context_summary_sqs_name" {
  description = ""
  type        = string
}

variable "admin_audit_logs_sqs_name" {
  description = "admin_audit_logs_sqs_name"
  type        = string
}

variable "api_gateway_sqs_role_arn" {
  description = "api gateway sqs role arn"
  type        = string
}

variable "appsync_url" {
  description = "app sync id"
}
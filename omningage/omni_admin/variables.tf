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

variable "release_version" {
  description = "release version"
  type        = string
}

variable "elasticache_endpoint" {
  description = "elasticache_endpoint"
  type        = string
}

variable "list_connect_resources_sqs_name" {
  description = "The name of the sync connect resources sqs name"
  type        = string
}

variable "describe_and_save_agent_hierarchy_group_sqs_name" {
  description = "describe_and_save_agent_hierarchy_group_sqs_name"
  type        = string
}

variable "describe_and_save_hours_of_operation_sqs_name" {
  description = "describe_and_save_hours_of_operation_sqs_name"
  type        = string
}

variable "describe_and_save_queue_sqs_name" {
  description = "describe_and_save_queue_sqs_name"
  type        = string
}

variable "admin_audit_logs_sqs_name" {
  description = "admin_audit_logs_sqs_name"
  type        = string
}

variable "cognito_user_pool_id" {
  description = "cognito_user_pool_id"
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

# variable "describe_connect_resources_sqs_name" {
#   description = "The name of the sync connect resources sqs name"
#   type        = string
# }

variable "describe_and_saveuser_sqs_name" {
  description = "The name of the sync connect resources sqs name"
  type        = string
}

variable "describe_and_save_routing_profile_sqs_name" {
  description = "The name of the sync connect resources sqs name"
  type        = string
}


variable "sqs_sync_connect_users_name" {
  description = "The name of the sync connect user sqs name"
  type        = string
}

variable "quick_connect_sync_sqs_url_name" {
  description = "Name of quickConnectSyncSqsUrl"
  type        = string
}

variable "create_route_response" {
  type    = bool
  default = false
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

variable "agent_websocket_api_endpoint" {
  description = "The name of the customer i.e b2c"
  type        = string
}

variable "iq_websocket_endpoint" {
  description = "The name of the customer i.e b2c"
  type        = string
}

variable "login_logout_sqs_url" {
  description = "The name of the customer i.e b2c"
  type        = string
}

variable "login_logout_sns_arn" {
  description = "The name of the customer i.e b2c"
  type        = string
}

variable "email_bucket_name" {
  description = "The name of the customer i.e b2c"
  type        = string
}

variable "announcement_sqs_name" {
  description = "The name of the announcement sqs name"
  type        = string
}

variable "userpool_arn" {
  description = "The name of the customer i.e b2c"
  type        = string
}

variable "rest_api_acm_arn" {
  description = "arn of ssl certificate for ws api"
  default     = ""
}

variable "custom_admin_api_url" {
  description = "Custom domain url for Admin"
  default     = ""
}

variable "api_gateway_sqs_role_arn" {
  description = "api gateway sqs role arn"
  default     = ""
}
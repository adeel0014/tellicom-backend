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

variable "outbound_email_sqs_name" {
  description = "The name of the customer i.e b2c"
  type        = string
}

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

variable "email_bucket_name" {
  description = "The name of the customer i.e dev"
  type        = string
}

variable "data_bucket_name" {
  description = "The name of the customer i.e dev"
  type        = string
}

variable "elasticache_endpoint" {
  description = "elasticache_endpoint"
  type        = string
}

variable "save_metadata_sqs_url" {
  description = "The name of the customer i.e dev"
  type        = string
}

variable "language_bucket_key" {
  description = "The name of the customer i.e dev"
  type        = string
}

variable "login_logout_sqs_url" {
  description = "The name of the customer i.e dev"
  type        = string
}

variable "login_logout_sns_arn" {
  description = "The name of the customer i.e dev"
  type        = string
}

variable "omni_chat_table_name" {
  description = "The name of the customer i.e dev"
  type        = string
}

variable "jwt_secret_key" {
  description = "The name of the customer i.e dev"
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


variable "whatsapp_chat_table" {
  description = "The name of the customer i.e b2c"
  type        = string
}

variable "ws_acm_arn" {
  description = "arn of ssl certificate for ws api"
  default     = ""
}

variable "rest_api_acm_arn" {
  description = "arn of ssl certificate for rest api"
  default     = ""
}

variable "custom_ws_url" {
  description = "Custom domain url for Websocket"
  default     = ""
}

variable "custom_agent_api_url" {
  description = "Custom domain url for Agent"
  default     = ""
}

variable "send_message_fifo_sqs_name" {
  description = "Custom domain url for Agent"
  default     = ""
}

variable "update_message_status_fifo_sqs_name" {
  description = "Custom domain url for Agent"
  default     = ""
}

variable "api_gateway_sqs_role_arn" {
  description = "api gateway sqs role arn"
  default     = ""
}

variable "appsync_id" {
  description = "app sync id"
}

variable "appsync_url" {
  description = "app sync id"
}
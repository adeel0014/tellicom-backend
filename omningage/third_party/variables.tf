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

variable "email_notification_funtion_name" {
  description = "The name of the customer i.e b2c"
  type        = string
}

variable "email_bucket_name" {
  description = "The name of the customer i.e b2c"
  type        = string
}

variable "email_fetch_limit" {
  description = "The number of email to fetch in one invocation"
  type        = number
  default     = 3
}

variable "inbound_email_sqs_name" {
  description = "The name of the customer i.e b2c"
  type        = string
}

variable "outbound_email_sqs_name" {
  description = "The name of the customer i.e b2c"
  type        = string
}

variable "facebook_chat_table" {
  description = "The name of the customer i.e b2c"
  type        = string
}

variable "payshield_access_key" {
  description = "The name of the customer i.e b2c"
  type        = string
}

variable "payshield_access_secret" {
  description = "The name of the customer i.e b2c"
  type        = string
}

variable "whatsapp_chat_table" {
  description = "The name of the customer i.e b2c"
  type        = string
}

variable "rest_api_acm_arn" {
  description = "arn of ssl certificate for rest api"
  default     = ""
}

variable "custom_third_party_url" {
  description = "Custom domain url for Thirdparty"
  default     = ""
}
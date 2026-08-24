variable "org" {
  description = "The name of the project i.e om"
  type        = string
}

variable "account" {
  description = "The name of the customer i.e saas-6448"
  type        = string
}

variable "env" {
  description = "The environment name i.e dev"
  type        = string
}

variable "subnet_for_lambda" {
  type        = list(string)
  description = "ID of subnet"
}

variable "sg_for_lambda" {
  type        = list(string)
  description = "ID of Security Group"
}

variable "lambda_role_arn" {
  description = "IAM role ARN for Lambda functions"
  type        = string
}

variable "release_version" {
  description = "Release version for image tagging"
  type        = string
}

variable "elasticache_endpoint" {
  description = "ElastiCache endpoint"
  type        = string
}

variable "purge_user_events_sqs_name" {
  description = "SQS queue name for purge user events"
  type        = string
}

variable "purge_ctr_events_sqs_name" {
  description = "SQS queue name for purge CTR events"
  type        = string
}

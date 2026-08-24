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
variable "subnet_for_lambda" {
  type        = list(string)
  description = "ID of subnet"
}
variable "sg_for_lambda" {
  type        = list(string)
  description = "ID of Security Group"
}

# Other variables for the Lambda function
variable "org" {
  description = "The name of the project i.e ris"
  type        = string
}

variable "account" {
  description = "The name of the customer i.e b2c"
  type        = string
}

variable "lambda_timeout" {
  description = "The name of the customer i.e b2c"
  type        = number
  default     = 10
}

variable "memory_size" {
  description = "The memory of lambda function"
  type        = number
  default     = 256
}

variable "maximum_retry_attempts" {
  description = "The name of the customer i.e b2c"
  type        = number
  default     = 2
}

variable "env" {
  description = "The name of the customer i.e dev"
  type        = string
}

variable "env_vars" {
  description = "Environment variable of lambda function"
  type        = map(string)
  default     = {}
}


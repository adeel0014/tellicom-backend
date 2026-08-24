variable "lambda_function_name" {
  description = "Name of the Lambda function"
  default     = ""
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

variable "env" {
  description = "The name of the customer i.e dev"
  type        = string
}

variable "event_name" {
  description = "The name of the customer i.e dev"
  type        = string
}

variable "lambda_function_arn" {
  description = "The name of the customer i.e dev"
  type        = string
}

variable "schedule_expression" {
  description = "The name of the customer i.e dev"
  type        = string
}

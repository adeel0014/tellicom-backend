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

variable "lambda_function_arn" {
  description = "ARN of lambda function"
  type        = string
}

variable "create_route_response" {
  type    = bool
  default = true
}

variable "websocket_id" {
  type    = string
  default = ""
}

variable "route_key" {
  type    = string
  default = ""
}

variable "function_name" {
  type = string
}
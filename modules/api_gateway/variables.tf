variable "rest_api_id" {
  type = string
}

variable "http_method" {
  type = string
}

variable "lambda_function_invoke_arn" {
  type = string
}

variable "resource_id" {
  type    = string
  default = ""
}

variable "lambda_function_name" {
  type = string
}

variable "execution_arn" {
  type = string
}

variable "authorization_type" {
  type    = string
  default = "NONE"
}

variable "authorizer_id" {
  type    = string
  default = ""
}

variable "create_options_method" {
  type = bool
}


variable "api_gateway_integration_type" {
  type    = string
  default = "AWS_PROXY"
}

variable "add_request_parameters" {
  description = "Whether to add request parameters"
  type        = bool
  default     = false
}

variable "credentials" {
  type    = bool
  default = false
}

variable "api_gateway_role_arn" {
  type    = string
  default = ""
}

variable "request_parameters" {
  description = "Request parameters for the API Gateway integration"
  type        = map(any)
  default     = {}
}

variable "is_fifo_queue" {
  description = "Whether the SQS queue is a FIFO queue (adds MessageGroupId and MessageDeduplicationId to the request template)"
  type        = bool
  default     = true
}


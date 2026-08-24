data "aws_ecr_image" "existing_image" {
  repository_name = var.repository_name
  image_tag       = var.image_tag
}

data "aws_ecr_repository" "existing_repo" {
  name = var.repository_name
}

resource "aws_lambda_function" "lambda_function" {
  function_name = "${var.org}-${var.account}-${var.env}-${var.function_name}-001"
  role          = var.lambda_role_arn
  image_uri     = "${data.aws_ecr_repository.existing_repo.repository_url}@${data.aws_ecr_image.existing_image.image_digest}"
  timeout       = var.lambda_timeout
  package_type  = "Image"
  memory_size   = var.memory_size

  vpc_config {
    subnet_ids         = var.subnet_for_lambda
    security_group_ids = var.sg_for_lambda
  }
  environment {
    variables = var.env_vars
  }

}

resource "aws_lambda_function_event_invoke_config" "example" {
  function_name          = "${var.org}-${var.account}-${var.env}-${var.function_name}-001"
  maximum_retry_attempts = var.maximum_retry_attempts

  depends_on = [resource.aws_lambda_function.lambda_function]
}

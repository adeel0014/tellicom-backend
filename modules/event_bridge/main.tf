resource "aws_cloudwatch_event_rule" "cloudwatch_event_rule" {
  name                = "${var.org}-${var.account}-${var.env}-${var.event_name}"
  schedule_expression = var.schedule_expression #"rate(5 minutes)"
}

resource "aws_cloudwatch_event_target" "event_bridge_lambda_target" {
  rule      = aws_cloudwatch_event_rule.cloudwatch_event_rule.name
  arn       = var.lambda_function_arn
  target_id = "CrossRegionDestinationBus"
}

resource "aws_lambda_permission" "event_bridge_lambda_permission_metadata" {
  statement_id  = "AllowExecutionFromCloudWatch"
  action        = "lambda:InvokeFunction"
  function_name = var.lambda_function_name
  principal     = "events.amazonaws.com"
  source_arn    = aws_cloudwatch_event_rule.cloudwatch_event_rule.arn
}
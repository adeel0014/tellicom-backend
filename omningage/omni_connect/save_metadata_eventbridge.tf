resource "aws_cloudwatch_event_rule" "metadata_event_rule" {
  name                = "${var.org}-${var.account}-${var.env}-${var.function_name}-metadata"
  schedule_expression = "rate(5 minutes)"
}

resource "aws_cloudwatch_event_target" "event_bridge_lambda_target_update_rds_token" {
  rule      = aws_cloudwatch_event_rule.metadata_event_rule.name
  arn       = module.handle_save_meta_data.lambda_function_arn
  target_id = "CrossRegionDestinationBus"
}

resource "aws_lambda_permission" "event_bridge_lambda_permission_metadata" {
  statement_id  = "AllowExecutionFromCloudWatch"
  action        = "lambda:InvokeFunction"
  function_name = module.handle_save_meta_data.lambda_function_name
  principal     = "events.amazonaws.com"
  source_arn    = aws_cloudwatch_event_rule.metadata_event_rule.arn
}
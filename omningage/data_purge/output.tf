output "purge_scheduler_function_name" {
  value = module.purge_scheduler.lambda_function_name
}

output "purge_user_events_function_name" {
  value = module.purge_user_events.lambda_function_name
}

output "purge_ctr_events_function_name" {
  value = module.purge_ctr_events.lambda_function_name
}

output "PAYSHIELD_ACCESS_KEY" {
  value = jsondecode(data.aws_secretsmanager_secret_version.omni_secret_version.secret_string)["PAYSHIELD_ACCESS_KEY"]
}

output "PAYSHIELD_ACCESS_SECRET" {
  value = jsondecode(data.aws_secretsmanager_secret_version.omni_secret_version.secret_string)["PAYSHIELD_ACCESS_SECRET"]
}

output "JWT_SECRET_KEY" {
  value = jsondecode(data.aws_secretsmanager_secret_version.omni_secret_version.secret_string)["JWT_SECRET_KEY"]
}

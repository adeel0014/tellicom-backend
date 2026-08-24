data "aws_secretsmanager_secret" "omni_secret" {
  name = "omningage/${var.env}/config"
}

data "aws_secretsmanager_secret_version" "omni_secret_version" {
  secret_id     = data.aws_secretsmanager_secret.omni_secret.id
  version_stage = "AWSCURRENT" # Specifies the current version of the secret
}

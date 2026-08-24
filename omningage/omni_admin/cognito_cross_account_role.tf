data "aws_caller_identity" "current" {}

resource "aws_iam_role" "cognito_cross_account_role" {
  name = "${var.org}-${var.account}-${var.env}-cognito-crossaccount-role-001"

  assume_role_policy = jsonencode({
    Version : "2012-10-17",
    Statement : [
      {
        Effect : "Allow",
        Principal : {
          AWS : "arn:aws:iam::${data.aws_caller_identity.current.account_id}:root"
        },
        Action : "sts:AssumeRole"
      }
    ]
  })
}

resource "aws_iam_policy" "cognito_cross_account_policy" {
  name        = "${var.org}-${var.account}-${var.env}-cognito-crossaccount-policy-001"
  description = "STS AssumeRole policy for omni"

  policy = jsonencode({
    Version = "2012-10-17",
    Statement = [
      {
        Effect = "Allow",
        "Action" : [
          "cognito-idp:ForgotPassword",
          "cognito-idp:ConfirmForgotPassword"
        ],
        Resource = "${var.userpool_arn}"
      }
    ]
  })
}

resource "aws_iam_role_policy_attachment" "cognito_role_attachment" {
  policy_arn = aws_iam_policy.cognito_cross_account_policy.arn
  role       = aws_iam_role.cognito_cross_account_role.name
}
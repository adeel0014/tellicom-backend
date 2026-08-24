resource "aws_iam_role" "lambda_role" {
  name = "CognitoRole-For-Cross-Account"

  assume_role_policy = jsonencode({
    Version = "2012-10-17",
    Statement = [
      {
        Action = "sts:AssumeRole",
        Effect = "Allow",
        Principal = {
          Service = "lambda.amazonaws.com"
        }
      }
    ]
  })
}

resource "aws_iam_policy_attachment" "cognito_policy_attachment" {
  name       = "cognito-policy-attachment"
  roles      = [aws_iam_role.lambda_role.name]
  policy_arn = "arn:aws:iam::aws:policy/YourCognitoPolicyARN"
}

output "lambda_role_arn" {
  value = aws_iam_role.lambda_role.arn
}

terraform {
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0.0"
    }
  }
}

provider "aws" {
  # Getting AWS CLI Profile
  profile = "${var.org}-${var.env}-${var.account}"
  region  = var.terraform_provider_region

  default_tags {
    tags = {
      "Terraform" : "True",
      "ProjectName" : "Omningage"
    }
  }
}


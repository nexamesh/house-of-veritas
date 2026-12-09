# Backend configuration for Terraform state
# Use this file with: terraform init -backend-config="backend.hcl"

resource_group_name  = "nl-prod-hov-tfstate-rg"
storage_account_name = "nlprodhovtfstate"
container_name       = "tfstate"
key                  = "production-celladore.terraform.tfstate"

variable "environment" {
  description = "Environment name (prod, dev, staging)"
  type        = string
  default     = "prod"
}

variable "location" {
  description = "Azure region"
  type        = string
  default     = "South Africa North"
}

variable "location_short" {
  description = "Short location code for naming"
  type        = string
  default     = ""
}

variable "project_prefix" {
  description = "Project naming prefix"
  type        = string
  default     = "nl"
}

variable "project_name" {
  description = "Project short name"
  type        = string
  default     = "hov"
}

variable "resource_group_name" {
  description = "Name of the resource group"
  type        = string
  default     = "nl-prod-hov-rg"
}

# Network variables
variable "vnet_name" {
  description = "Virtual network name"
  type        = string
  default     = "nl-prod-hov-vnet"
}

variable "vnet_address_space" {
  description = "Address space for VNet"
  type        = string
  default     = "10.0.0.0/16"
}

variable "gateway_subnet_prefix" {
  description = "Gateway subnet prefix"
  type        = string
  default     = "10.0.1.0/24"
}

variable "container_subnet_prefix" {
  description = "Container subnet prefix"
  type        = string
  default     = "10.0.2.0/24"
}

variable "database_subnet_prefix" {
  description = "Database subnet prefix"
  type        = string
  default     = "10.0.3.0/24"
}
variable "app_service_subnet_prefix" {
  description = "App Service integration subnet prefix"
  type        = string
  default     = "10.0.4.0/24"
}

variable "private_endpoint_subnet_prefix" {
  description = "Private endpoint subnet prefix"
  type        = string
  default     = "10.0.5.0/24"
}


# Storage variables
variable "storage_account_name" {
  description = "Storage account name (must be globally unique, no hyphens)"
  type        = string
  default     = "nlprodhovst"
}

variable "storage_account_replication_type" {
  description = "Storage account replication type"
  type        = string
  default     = "LRS"

  validation {
    condition     = contains(["LRS", "GRS", "RAGRS", "ZRS", "GZRS", "RAGZRS"], var.storage_account_replication_type)
    error_message = "storage_account_replication_type must be one of LRS, GRS, RAGRS, ZRS, GZRS, or RAGZRS."
  }
}

variable "storage_network_default_action" {
  description = "Default network action for the storage account firewall"
  type        = string
  default     = "Allow"

  validation {
    condition     = contains(["Allow", "Deny"], var.storage_network_default_action)
    error_message = "storage_network_default_action must be Allow or Deny."
  }
}

# O6 restricted evidence storage remains disabled until private role IDs and
# the full privacy-accountability record are approved outside Git and Baton.
variable "enable_restricted_evidence_store" {
  description = "Whether to provision the dedicated O6 restricted evidence store"
  type        = bool
  default     = false
}

variable "restricted_evidence_storage_account_name" {
  description = "Globally unique name for the dedicated O6 restricted evidence storage account"
  type        = string
  default     = "nlprodhovrestricted"
}

variable "restricted_evidence_replication_type" {
  description = "Replication type for restricted evidence storage"
  type        = string
  default     = "LRS"

  validation {
    condition     = contains(["LRS", "ZRS", "GRS", "GZRS"], var.restricted_evidence_replication_type)
    error_message = "restricted_evidence_replication_type must be LRS, ZRS, GRS, or GZRS."
  }
}

variable "restricted_evidence_container_name" {
  description = "Private container for O6 reviewer evidence"
  type        = string
  default     = "reviewer-evidence"
}

variable "restricted_evidence_researcher_object_ids" {
  description = "Approved Microsoft Entra object IDs for named restricted-evidence researchers"
  type        = set(string)
  default     = []
}

variable "restricted_evidence_retention_days" {
  description = "Maximum age before restricted evidence blobs, versions, and snapshots are deleted"
  type        = number
  default     = 90
}

variable "restricted_evidence_soft_delete_days" {
  description = "Short recovery period for accidental restricted evidence deletion"
  type        = number
  default     = 7
}

variable "restricted_evidence_audit_workspace_name" {
  description = "Dedicated Log Analytics workspace for restricted Blob access events"
  type        = string
  default     = "nl-prod-hov-restricted-law"
}

variable "restricted_evidence_audit_retention_days" {
  description = "Retention period for restricted Blob access audit events"
  type        = number
  default     = 180
}

# Security variables
variable "key_vault_name" {
  description = "Key Vault name (must be globally unique)"
  type        = string
  default     = "nl-prod-hov-kv"
}

variable "terraform_key_vault_access_policy_object_id" {
  description = "Microsoft Entra object ID for the deploy principal granted Key Vault data-plane access (nl-prod-hov-deploy in celladore-sub)"
  type        = string
  default     = "be4fb135-a8a4-41a1-b4d1-e13142ce0e7a"
}

variable "key_vault_operator_object_ids" {
  description = "Microsoft Entra object IDs of operators granted Get/List/Set on Key Vault secrets. This vault uses access policies, so subscription Owner grants nothing without being listed here."
  type        = list(string)
  # Supplied per environment (CI: HOV_KEY_VAULT_OPERATOR_OBJECT_IDS) because object
  # IDs differ per tenant. The previous default belonged to the old tenant.
  default = []
}

variable "key_vault_network_default_action" {
  description = "Default network action for the Key Vault firewall"
  type        = string
  default     = "Allow"

  validation {
    condition     = contains(["Allow", "Deny"], var.key_vault_network_default_action)
    error_message = "key_vault_network_default_action must be Allow or Deny."
  }
}

# Database variables
variable "db_server_name" {
  description = "PostgreSQL server name"
  type        = string
  default     = "nl-prod-hov-pg"
}

variable "db_admin_username" {
  description = "Database admin username"
  type        = string
  default     = "hov_admin"
}

variable "db_admin_password" {
  description = "Database admin password"
  type        = string
  sensitive   = true
}

variable "db_sku_name" {
  description = "PostgreSQL Flexible Server Terraform SKU. B_Standard_B1ms is the cheapest burstable option available in South Africa North."
  type        = string
  default     = "B_Standard_B1ms"
}

variable "db_storage_mb" {
  description = "PostgreSQL storage in MB. 32768 is the minimum managed disk size returned in South Africa North."
  type        = number
  default     = 32768
}

variable "db_app_database_name" {
  description = "Database name for the House of Veritas web app"
  type        = string
  default     = "house_of_veritas"
}

variable "cosmos_account_name" {
  description = "Cosmos DB account name (Mongo API)"
  type        = string
  default     = "nlprodhovcosmos"
}

variable "cosmos_mongo_database_name" {
  description = "Cosmos Mongo database name"
  type        = string
  default     = "house_of_veritas"
}

variable "cosmos_mongo_collection_name" {
  description = "Cosmos Mongo collection name"
  type        = string
  default     = "kiosk_requests"
}

variable "cosmos_mongo_throughput" {
  description = "Cosmos Mongo throughput (RU/s)"
  type        = number
  default     = 400
}

variable "cosmos_public_network_access_enabled" {
  description = "Enable public network access for Cosmos DB"
  type        = bool
  default     = false
}

variable "cosmos_enable_free_tier" {
  description = "Enable Cosmos DB free tier"
  type        = bool
  default     = true
}

variable "enable_cosmos_mongo" {
  description = "Whether to provision Cosmos DB Mongo resources"
  type        = bool
  default     = true
}

variable "enable_database" {
  description = "Whether to provision PostgreSQL Flexible Server resources"
  type        = bool
  default     = true
}

variable "enable_operational_services" {
  description = "Whether to provision always-on DocuSeal and Baserow container instances"
  type        = bool
  default     = false
}

variable "enable_application_gateway" {
  description = "Whether to provision Application Gateway WAF and its public IP"
  type        = bool
  default     = false
}

variable "enable_dns_records" {
  description = "Whether Terraform should manage docs/ops/root Azure DNS records"
  type        = bool
  default     = false
}

variable "enable_functions" {
  description = "Whether to provision the Azure Function App automation stack"
  type        = bool
  default     = false
}

variable "enable_monitoring" {
  description = "Whether to provision Log Analytics and metric alerts"
  type        = bool
  default     = false
}

variable "enable_radar_alerts" {
  description = "Whether to provision Deal Radar ingestion alert rules"
  type        = bool
  default     = false
}

variable "enable_document_intelligence" {
  description = "Whether to provision Azure AI Document Intelligence"
  type        = bool
  default     = false
}

# Container variables
variable "docuseal_container_name" {
  description = "DocuSeal container instance name"
  type        = string
  default     = "nl-prod-hov-aci-docuseal"
}

variable "baserow_container_name" {
  description = "Baserow container instance name"
  type        = string
  default     = "nl-prod-hov-aci-baserow"
}

# Gateway variables
variable "app_gateway_name" {
  description = "Application Gateway name"
  type        = string
  default     = "nl-prod-hov-agw"
}

# Web App variables
variable "web_app_name" {
  description = "Azure Web App name for the Next.js frontend"
  type        = string
  default     = "nl-prod-hov-app"
}

# Function App variables
variable "function_app_name" {
  description = "Azure Function App name"
  type        = string
  default     = "nl-prod-hov-func"
}

variable "functions_storage_account_name" {
  description = "Storage account for Function App code (must be globally unique, no hyphens)"
  type        = string
  default     = "nlprodhovfuncst"
}

variable "baserow_api_token" {
  description = "Baserow API token for function app integrations"
  type        = string
  sensitive   = true
  default     = ""
}

variable "baserow_database_id" {
  description = "Baserow database ID for operational data"
  type        = string
  default     = ""
}

variable "baserow_table_employees" {
  description = "Baserow table ID for Employees"
  type        = string
  default     = "0"
}

variable "baserow_table_assets" {
  description = "Baserow table ID for Assets"
  type        = string
  default     = "0"
}

variable "baserow_table_tasks" {
  description = "Baserow table ID for Tasks"
  type        = string
  default     = "0"
}

variable "baserow_table_time_clock" {
  description = "Baserow table ID for Time Clock Entries"
  type        = string
  default     = "0"
}

variable "baserow_table_incidents" {
  description = "Baserow table ID for Incidents"
  type        = string
  default     = "0"
}

variable "baserow_table_vehicle_logs" {
  description = "Baserow table ID for Vehicle Logs"
  type        = string
  default     = "0"
}

variable "baserow_table_expenses" {
  description = "Baserow table ID for Expenses"
  type        = string
  default     = "0"
}

variable "baserow_table_document_expiry" {
  description = "Baserow table ID for Document Expiry"
  type        = string
  default     = "0"
}

variable "baserow_table_leave_requests" {
  description = "Baserow table ID for Leave Requests"
  type        = string
  default     = "0"
}

variable "baserow_table_loans" {
  description = "Baserow table ID for Loans/Advances"
  type        = string
  default     = "0"
}

variable "baserow_table_petty_cash" {
  description = "Baserow table ID for Petty Cash"
  type        = string
  default     = "0"
}

variable "baserow_table_onboarding_checklist" {
  description = "Baserow table ID for Onboarding Checklist"
  type        = string
  default     = "0"
}

variable "baserow_table_budget" {
  description = "Baserow table ID for Budget"
  type        = string
  default     = "0"
}

variable "baserow_table_ppe" {
  description = "Baserow table ID for PPE/Equipment"
  type        = string
  default     = "0"
}

variable "baserow_table_policy_versions" {
  description = "Baserow table ID for Policy Versions"
  type        = string
  default     = "0"
}

variable "baserow_table_contractor_contracts" {
  description = "Baserow table ID for Contractor Contracts"
  type        = string
  default     = "0"
}

variable "baserow_table_insurance_claims" {
  description = "Baserow table ID for Insurance Claims"
  type        = string
  default     = "0"
}

variable "baserow_table_deal_radar_listings" {
  description = "Baserow table ID for Deal Radar listings"
  type        = string
  default     = ""
}

variable "baserow_table_deal_radar_quarantine" {
  description = "Baserow table ID for Deal Radar quarantine"
  type        = string
  default     = ""
}

variable "baserow_table_marketplace_listings" {
  description = "Baserow table ID for marketplace listings (Record ID + Data fields)"
  type        = string
  default     = ""
}

variable "baserow_table_sale_assets" {
  description = "Baserow table ID for sale-tracked assets (Record ID + Data fields)"
  type        = string
  default     = ""
}

variable "radar_enabled" {
  description = "Expose and publish the public Deal Radar experience"
  type        = bool
  default     = false
}

variable "radar_seed_enabled" {
  description = "Allow the Deal Radar seed source to run"
  type        = bool
  default     = false
}

variable "radar_row_delta_threshold_pct" {
  description = "Percent row-count delta that quarantines a Deal Radar ingestion batch"
  type        = number
  default     = 60
}

variable "docuseal_api_key" {
  description = "DocuSeal API key for function app integrations"
  type        = string
  sensitive   = true
  default     = ""
}

variable "docuseal_webhook_secret" {
  description = "Secret for validating DocuSeal webhook signatures"
  type        = string
  sensitive   = true
  default     = ""
}

variable "acs_connection_string" {
  description = "Azure Communication Services connection string for email"
  type        = string
  sensitive   = true
  default     = ""
}

variable "admin_phone" {
  description = "Admin phone number for SMS alerts"
  type        = string
  default     = ""
}

# Domain variables
variable "domain_name" {
  description = "Domain name for the application"
  type        = string
  default     = "nexamesh.ai"
}
variable "custom_domain" {
  description = "Custom hostname bound to the HOV web app. Empty binds none. Set it only once DNS for the hostname points at this app, or the binding fails domain verification."
  type        = string
  default     = ""
}

# -----------------------------------------------------------------------------
# Auth.js v5 + Mystira OIDC (relying party: neuralliquid-hov-web)
# -----------------------------------------------------------------------------
# WARNING: this default does NOT match production. Verified 2026-08-07.
#
#   default (here):  https://identity.mystira.app
#   nl-prod-hov-app: https://mys-dev-id-webapi.azurewebsites.net
#
# Production authenticates against the *dev* Mystira Identity host, with a
# dev-default client secret. So a plain `terraform apply` will flip production
# authentication to the production IdP while leaving the client secret pointing
# at the dev one — which will break sign-in, not fix it. A real plan on
# 2026-08-07 showed exactly that change queued.
#
# Until the move is done deliberately, pin the live value for any apply:
#
#   -var 'mystira_oidc_issuer=https://mys-dev-id-webapi.azurewebsites.net'
#
# Completing the move means registering HOV at identity.mystira.app with the
# right redirect URIs, issuing a client secret there, storing it in
# nl-prod-hov-kv, and changing issuer and secret together. See
# docs/handoffs/2026-07-23-hov-mystira-oidc-prod-closeout.md.
#
# The issuer host is public config, not a secret; keep the client secret in Key
# Vault and reference it via mystira_oidc_client_secret_key_vault_secret_name.
variable "mystira_oidc_issuer" {
  description = "Mystira OIDC issuer URL. NOTE: the default does not match production — see the comment above before applying."
  type        = string
  default     = "https://identity.mystira.app"
}

variable "mystira_oidc_authorization_endpoint" {
  description = "Browser-facing Mystira authorization endpoint on the isolated HOV login hostname"
  type        = string
  default     = "https://login.hov.neuralliquid.ai/connect/authorize"

  validation {
    condition     = var.mystira_oidc_authorization_endpoint == "https://login.hov.neuralliquid.ai/connect/authorize"
    error_message = "mystira_oidc_authorization_endpoint must remain https://login.hov.neuralliquid.ai/connect/authorize."
  }
}

variable "mystira_oidc_end_session_endpoint" {
  description = "Browser-facing Mystira end-session endpoint on the isolated HOV login hostname"
  type        = string
  default     = "https://login.hov.neuralliquid.ai/connect/endsession"

  validation {
    condition     = var.mystira_oidc_end_session_endpoint == "https://login.hov.neuralliquid.ai/connect/endsession"
    error_message = "mystira_oidc_end_session_endpoint must remain https://login.hov.neuralliquid.ai/connect/endsession."
  }
}

variable "mystira_oidc_client_id" {
  description = "Mystira OIDC client ID for the House of Veritas relying party"
  type        = string
  default     = "neuralliquid-hov-web"
}

# Prefer Key Vault references via mystira_oidc_client_secret_key_vault_secret_name.
# This plaintext variable remains only as a fallback escape hatch for non-prod or
# emergency use; never commit a real value.
variable "mystira_oidc_client_secret" {
  description = "Mystira OIDC client secret for the House of Veritas relying party"
  type        = string
  sensitive   = true
  default     = ""
}

# Pinned to the canonical public host. Auth.js MUST emit callback URLs on the
# exact host the Mystira IdP allowlists for the neuralliquid-hov-web client
# (https://hov.neuralliquid.ai/api/auth/callback/mystira). The app is reachable
# at both hov.neuralliquid.ai and nl-prod-hov-app.azurewebsites.net; deriving the
# callback from the request host would produce the azurewebsites.net URL, which
# the IdP rejects (ID2043). Pinning AUTH_URL forces the allowlisted host
# regardless of entry point. Change this only alongside the IdP redirect-URI
# allowlist in phoenixvc/mystira-workspace.
variable "auth_url" {
  description = "Canonical public base URL for Auth.js (must match the IdP-allowlisted callback host)"
  type        = string
  default     = "https://hov.neuralliquid.ai"
}

# SMTP variables
variable "smtp_host" {
  description = "SMTP server host (used by DocuSeal — ACS Email exposes SMTP relay at smtp.azurecomm.net)"
  type        = string
  default     = "smtp.azurecomm.net"
}

variable "smtp_port" {
  description = "SMTP server port"
  type        = string
  default     = "587"
}

variable "smtp_username" {
  description = "SMTP username"
  type        = string
  default     = "apikey"
}

variable "smtp_password" {
  description = "SMTP password"
  type        = string
  sensitive   = true
}

# Document Intelligence (OCR) variables
variable "document_intelligence_name" {
  description = "Name of the Document Intelligence account"
  type        = string
  default     = "nl-prod-hov-di"
}

# DNS variables
variable "dns_zone_name" {
  description = "Azure DNS zone name"
  type        = string
  default     = "nexamesh.ai"
}

variable "dns_zone_resource_group" {
  description = "Resource group containing the DNS zone"
  type        = string
  default     = "mys-global-shared-rg"
}

# SSL Certificate variables
variable "ssl_certificate_data" {
  description = "SSL certificate data (base64 encoded PFX)"
  type        = string
  sensitive   = true
  default     = ""
}

variable "ssl_certificate_password" {
  description = "SSL certificate password"
  type        = string
  sensitive   = true
  default     = ""
}

variable "deployer_ip" {
  description = "Public IP of the deployer (CI runner) to whitelist on Key Vault and Storage firewalls"
  type        = string
  default     = ""
}

variable "ci_allowed_ip_ranges" {
  description = "CIDR blocks for CI runners (e.g. GitHub Actions IPs from api.github.com/meta). When set, used instead of deployer_ip for persistent firewall rules."
  type        = list(string)
  default     = []
}

variable "storage_operator_ip_addresses" {
  description = "Persistent public IPs of human operators allowed through the app storage firewall. Unlike deployer_ip these are not cleared after apply, so a manually added operator rule is not removed as drift."
  type        = list(string)
  default     = []
}

variable "mystira_oidc_client_secret_key_vault_secret_name" {
  description = "Name of the HOV Key Vault secret containing the Mystira OIDC client secret. When set, the web app receives a Key Vault reference instead of a plaintext secret."
  type        = string
  default     = "mystira-oidc-client-secret"
}

variable "sluice_base_url" {
  description = "OpenAI-compatible Sluice LiteLLM gateway base URL"
  type        = string
  default     = "https://litellm.sluice.celladoresystems.com"
}

variable "sluice_guidance_model" {
  description = "Sluice policy alias used for multimodal task guidance"
  type        = string
  default     = "cheap-long-context"

  validation {
    condition     = contains(["cheap-long-context", "premium"], var.sluice_guidance_model)
    error_message = "sluice_guidance_model must be a vision-capable Sluice policy alias."
  }
}

variable "sluice_api_key_key_vault_secret_name" {
  description = "Name of the HOV Key Vault secret containing the Sluice service virtual key"
  type        = string
  default     = "sluice-api-key"
}

variable "estate_backend" {
  description = "Datastore backing estate and radar data: \"baserow\" or \"postgres\". Falls back to Baserow when postgres is selected but unconfigured."
  type        = string
  default     = "postgres"

  validation {
    condition     = contains(["baserow", "postgres"], var.estate_backend)
    error_message = "estate_backend must be either \"baserow\" or \"postgres\"."
  }
}

variable "estate_database_url" {
  description = "PostgreSQL connection string for estate/radar data. Supplied out of band; never committed."
  type        = string
  default     = ""
  sensitive   = true
}

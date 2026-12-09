# The deploy service principal's Key Vault access policy was created outside
# Terraform when the celladore-sub stack was bootstrapped. Adopt it so the
# apply does not fail with "already exists".
import {
  to = module.security.azurerm_key_vault_access_policy.terraform
  id = "/subscriptions/9703d718-09b0-42ce-8e80-5534ba074514/resourceGroups/nl-prod-hov-rg/providers/Microsoft.KeyVault/vaults/nl-prod-hov-kv/objectId/be4fb135-a8a4-41a1-b4d1-e13142ce0e7a"
}

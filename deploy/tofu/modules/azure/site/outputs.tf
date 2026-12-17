output "origin" {
  description = "The site's HTTPS origin, which the relay and the issuer's redirect URL are told."
  value       = "https://${azurerm_cdn_frontdoor_endpoint.this.host_name}"
}

output "host_name" {
  description = "Host the site is served on."
  value       = azurerm_cdn_frontdoor_endpoint.this.host_name
}

output "rule_set_id" {
  description = "Rule set the site's response headers are written into."
  value       = azurerm_cdn_frontdoor_rule_set.this.id
}

output "storage_account_name" {
  description = "Storage account that holds the site's files."
  value       = azurerm_storage_account.this.name
}

output "files" {
  description = "How many files are published. Zero until the site has been built and applied again."
  value       = length(local.files)
}

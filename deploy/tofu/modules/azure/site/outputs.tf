output "origin" {
  description = "The site's HTTPS origin, which the relay and the issuer's redirect URL are told."
  value       = "https://${azurerm_static_web_app.this.default_host_name}"
}

output "host_name" {
  description = "Host the site is served on."
  value       = azurerm_static_web_app.this.default_host_name
}

output "deployment_token" {
  description = "Token that uploads the site's files. `stacks/azure/publish.ts` puts it in the repository's secrets."
  value       = azurerm_static_web_app.this.api_key
  sensitive   = true
}

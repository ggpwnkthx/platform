output "url" {
  description = "The relay's WebSocket URL, which the site is built with."
  value       = "wss://${azurerm_container_app.this.ingress[0].fqdn}/pg"
}

output "host" {
  description = "Host the relay is reached on."
  value       = azurerm_container_app.this.ingress[0].fqdn
}

output "principal_id" {
  description = "Object ID of the identity the app pulls its image with, or null where the image needs none."
  value       = try(azurerm_user_assigned_identity.this[0].principal_id, null)
}

output "id" {
  description = "Resource ID of the registry."
  value       = azurerm_container_registry.this.id
}

output "login_server" {
  description = "Host the registry's images are named by."
  value       = azurerm_container_registry.this.login_server
}

output "id" {
  description = "Resource ID of the server."
  value       = azurerm_postgresql_flexible_server.this.id
}

output "host" {
  description = "Host the relay connects to. It resolves to the private address inside the network."
  value       = azurerm_postgresql_flexible_server.this.fqdn
}

output "port" {
  description = "Port the relay connects to."
  value       = 5432
}

output "database_name" {
  description = "The database the platform is installed in."
  value       = var.database_name
}

output "administrator_upn" {
  description = "The Entra user who administers the server."
  value       = var.administrator_upn
}

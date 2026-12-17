output "app_subnet_id" {
  description = "Subnet the Container Apps environment is placed in, or null without a network."
  value       = var.enabled ? azurerm_subnet.apps[0].id : null
}

output "egress_ip_address" {
  description = "The one address the apps leave the network by, or null without a network."
  value       = var.enabled ? azurerm_public_ip.egress[0].ip_address : null
}

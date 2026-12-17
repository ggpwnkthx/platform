# Where the deployment's images are kept. The administrator account is off: a container app
# pulls with its own identity, which is given the registry's pull role beside the app.

resource "azurerm_container_registry" "this" {
  name                = var.name
  resource_group_name = var.resource_group_name
  location            = var.location
  sku                 = var.sku
  admin_enabled       = false
  tags                = var.tags
}

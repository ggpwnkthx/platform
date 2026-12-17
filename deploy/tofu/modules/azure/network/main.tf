# The network the Container Apps environment is placed in, and the gateway that gives its apps
# one address to leave by. The database is reached on its public endpoint, which allows that
# address and the operators'.
#
# With `enabled = false` there is no network at all. The apps then reach the database from
# addresses that are not fixed, and the database's firewall has to allow Azure as a whole.

resource "azurerm_virtual_network" "this" {
  count = var.enabled ? 1 : 0

  name                = "${var.name_prefix}-vnet"
  resource_group_name = var.resource_group_name
  location            = var.location
  address_space       = [var.address_space]
  tags                = var.tags
}

# Container Apps takes a /21 or larger. The delegation hands the subnet's addresses to the
# environment, and nothing else may be placed in it.
resource "azurerm_subnet" "apps" {
  count = var.enabled ? 1 : 0

  name                 = "${var.name_prefix}-apps"
  resource_group_name  = var.resource_group_name
  virtual_network_name = azurerm_virtual_network.this[0].name
  address_prefixes     = [cidrsubnet(var.address_space, 5, 0)]

  delegation {
    name = "environment"

    service_delegation {
      name = "Microsoft.App/environments"
      # The action the service gives the delegation, stated here so that it is not a change
      # on every plan.
      actions = ["Microsoft.Network/virtualNetworks/subnets/join/action"]
    }
  }
}

# The apps leave the network by one address, which is what a firewall rule can name. Without
# the gateway a subnet's addresses are not fixed, and there would be nothing to allow.
resource "azurerm_public_ip" "egress" {
  count = var.enabled ? 1 : 0

  name                = "${var.name_prefix}-egress"
  resource_group_name = var.resource_group_name
  location            = var.location
  allocation_method   = "Static"
  sku                 = "Standard"
  tags                = var.tags
}

resource "azurerm_nat_gateway" "this" {
  count = var.enabled ? 1 : 0

  name                = "${var.name_prefix}-egress"
  resource_group_name = var.resource_group_name
  location            = var.location
  sku_name            = "Standard"
  tags                = var.tags
}

resource "azurerm_nat_gateway_public_ip_association" "this" {
  count = var.enabled ? 1 : 0

  nat_gateway_id       = azurerm_nat_gateway.this[0].id
  public_ip_address_id = azurerm_public_ip.egress[0].id
}

resource "azurerm_subnet_nat_gateway_association" "apps" {
  count = var.enabled ? 1 : 0

  nat_gateway_id = azurerm_nat_gateway.this[0].id
  subnet_id      = azurerm_subnet.apps[0].id
}

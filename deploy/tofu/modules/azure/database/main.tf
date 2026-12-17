# Azure Database for PostgreSQL flexible server, as the operations guide describes it: there is
# no superuser, no pg_hba.conf and no postgresql.conf. A person signs in with a Microsoft Entra
# token that the server takes as the password, settings are server parameters, and network
# access is the firewall. A server delegated into a subnet has no public endpoint at all, and
# nothing here reaches one from inside a network, so the server is on its public endpoint and
# that endpoint allows the addresses it is given.
#
# What this module does not do is what needs a person: the database `platform` is made by the
# administrator, who then runs the installer, the scheduler script and the administrator
# bootstrap in it. See docs/operations.md.

data "azuread_user" "administrator" {
  user_principal_name = var.administrator_upn
}

resource "azurerm_postgresql_flexible_server" "this" {
  name                = var.name
  resource_group_name = var.resource_group_name
  location            = var.location
  version             = var.postgresql_version
  sku_name            = var.sku_name
  storage_mb          = var.storage_mb
  auto_grow_enabled   = true

  backup_retention_days        = var.backup_retention_days
  geo_redundant_backup_enabled = false

  public_network_access_enabled = var.public_network_access_enabled

  # Tokens alone: no login of the server's own has a password.
  authentication {
    active_directory_auth_enabled = true
    password_auth_enabled         = false
    tenant_id                     = var.tenant_id
  }

  dynamic "high_availability" {
    for_each = var.high_availability_mode == null ? [] : [var.high_availability_mode]

    content {
      mode = high_availability.value
    }
  }

  tags = var.tags

  lifecycle {
    # The service places the server in an availability zone of its own, and a write-only
    # attribute is never in state to compare with: neither is a change to make.
    ignore_changes = [zone, administrator_password_wo]
  }
}

# The administrator of the server: the Entra user who may make roles and databases, and who
# installs the platform. Their PostgreSQL role is their principal name, exactly as Entra spells it.
resource "azurerm_postgresql_flexible_server_active_directory_administrator" "this" {
  server_name         = azurerm_postgresql_flexible_server.this.name
  resource_group_name = var.resource_group_name
  principal_name      = var.administrator_upn
  principal_type      = "User"
  object_id           = data.azuread_user.administrator.object_id
  tenant_id           = var.tenant_id
}

# The operators who install and maintain the platform, and the address the relay reaches the
# server from.
resource "azurerm_postgresql_flexible_server_firewall_rule" "allowed" {
  for_each = toset(var.allowed_cidrs)

  name             = format("allowed-%02d", index(var.allowed_cidrs, each.value))
  server_id        = azurerm_postgresql_flexible_server.this.id
  start_ip_address = cidrhost(each.value, 0)
  end_ip_address   = cidrhost(each.value, -1)
}

# A stack without a network reaches the server from addresses that are not fixed, so the
# firewall has to allow Azure as a whole. That is every service in every Azure datacenter, and
# the server's own authentication is all that is left between them and the data.
resource "azurerm_postgresql_flexible_server_firewall_rule" "azure_services" {
  count = var.allow_azure_services ? 1 : 0

  name             = "allow-azure-services"
  server_id        = azurerm_postgresql_flexible_server.this.id
  start_ip_address = "0.0.0.0"
  end_ip_address   = "0.0.0.0"
}

locals {
  parameters = merge(
    {
      "azure.extensions"                    = join(",", sort(var.extensions))
      "statement_timeout"                   = tostring(var.statement_timeout_ms)
      "idle_in_transaction_session_timeout" = tostring(var.statement_timeout_ms)
    },
    var.cron_enabled
    ? {
      "shared_preload_libraries" = "pg_cron"
      "cron.database_name"       = var.database_name
    }
    : {},
    var.parameters,
  )
}

# Changing `shared_preload_libraries` restarts the server, as the service says it must.
resource "azurerm_postgresql_flexible_server_configuration" "this" {
  for_each = local.parameters

  name      = each.key
  server_id = azurerm_postgresql_flexible_server.this.id
  value     = each.value
}

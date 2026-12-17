# A Platform deployment on Azure, in one resource group of its own:
#
#   the site      a storage account's static website behind Front Door
#   the relay     a container app, behind the environment's HTTP ingress
#   the database  a flexible server that takes Microsoft Entra tokens
#   the issuer    an Entra application the browser signs in to
#
# The pieces are modules under ../../modules/azure, one for each thing a deployment is made
# of. A stack for another vendor has modules of the same names and the same outputs, so what
# is built from a stack's outputs — the site, the relay's environment — is the same whichever
# it is. See ../../README.md.

data "azurerm_client_config" "current" {}

locals {
  prefix = var.name_prefix

  # A storage account and a registry are named across all of Azure, so their names carry what
  # is particular to this resource group.
  unique = substr(
    replace(lower("${var.name_prefix}${substr(sha256(azurerm_resource_group.this.id), 0, 6)}"), "/[^a-z0-9]/", ""),
    0,
    18,
  )

  tags = merge({ project = "platform", environment = var.environment }, var.tags)

  dist      = abspath("${path.module}/${var.site_dist}")
  published = fileexists("${local.dist}/_headers")
}

resource "azurerm_resource_group" "this" {
  name     = "${var.name_prefix}-${var.environment}"
  location = var.location
  tags     = local.tags
}

module "network" {
  source = "../../modules/azure/network"

  name_prefix         = local.prefix
  resource_group_name = azurerm_resource_group.this.name
  location            = azurerm_resource_group.this.location
  enabled             = var.network_enabled
  address_space       = var.address_space
  tags                = local.tags
}

# A registry of the stack's own, unless the relay's image is given: then there is none here,
# and the image is pulled from where it is.
module "registry" {
  count = var.relay_image == null ? 1 : 0

  source = "../../modules/azure/registry"

  name                = "${local.unique}acr"
  resource_group_name = azurerm_resource_group.this.name
  location            = azurerm_resource_group.this.location
  tags                = local.tags
}

# The environment the relay runs in, and the only thing that runs in it. Its default domain
# names the relay: <app>.<environment default domain>.
resource "azurerm_container_app_environment" "this" {
  name                           = "${local.prefix}-${var.environment}"
  resource_group_name            = azurerm_resource_group.this.name
  location                       = azurerm_resource_group.this.location
  infrastructure_subnet_id       = var.network_enabled ? module.network.app_subnet_id : null
  internal_load_balancer_enabled = false

  # The environment is consumption only, which the service states as a profile of that name.
  workload_profile {
    name                  = "Consumption"
    workload_profile_type = "Consumption"
  }

  tags = local.tags
}

module "database" {
  source = "../../modules/azure/database"

  # A server's name is its host, and that is unique across Azure like the storage account's.
  name                = "${local.unique}-db"
  resource_group_name = azurerm_resource_group.this.name
  location            = azurerm_resource_group.this.location

  # The relay reaches the server on its public endpoint, from the one address the network's
  # gateway gives it. Without a network it reaches it from addresses that are not fixed, and
  # the firewall has to allow Azure as a whole.
  allowed_cidrs = (
    var.network_enabled
    ? concat(var.operator_cidrs, ["${module.network.egress_ip_address}/32"])
    : var.operator_cidrs
  )

  allow_azure_services = !var.network_enabled

  administrator_upn = var.administrator_upn
  tenant_id         = data.azurerm_client_config.current.tenant_id

  sku_name               = var.postgresql_sku_name
  storage_mb             = var.postgresql_storage_mb
  backup_retention_days  = var.postgresql_backup_retention_days
  high_availability_mode = var.postgresql_high_availability_mode
  extensions             = var.postgresql_extensions
  cron_enabled           = var.postgresql_cron_enabled
  parameters             = var.postgresql_parameters
  statement_timeout_ms   = var.statement_timeout_ms
  tags                   = local.tags
}

module "site" {
  source = "../../modules/azure/site"

  storage_account_name = "${local.unique}site"
  resource_group_name  = azurerm_resource_group.this.name
  location             = azurerm_resource_group.this.location
  profile_name         = "${local.prefix}-${var.environment}"
  endpoint_name        = "${local.prefix}-${var.environment}-site"
  frontdoor_sku        = var.frontdoor_sku
  dist                 = local.dist
  tags                 = local.tags
}

module "relay" {
  source = "../../modules/azure/relay"

  name                         = "${local.prefix}-relay"
  resource_group_name          = azurerm_resource_group.this.name
  location                     = azurerm_resource_group.this.location
  container_app_environment_id = azurerm_container_app_environment.this.id

  image = (
    var.relay_image != null
    ? var.relay_image
    : "${module.registry[0].login_server}/platform-relay:${var.relay_image_tag}"
  )
  registry_server = var.relay_image != null ? null : module.registry[0].login_server
  registry_id     = var.relay_image != null ? null : module.registry[0].id

  origins       = module.site.origin
  database_host = module.database.host

  min_replicas        = var.relay_min_replicas
  max_replicas        = var.relay_max_replicas
  concurrent_sessions = var.relay_concurrent_sessions
  max_sessions        = var.relay_max_sessions
  per_ip              = var.relay_per_ip
  per_role            = var.relay_per_role
  max_logging_in      = var.relay_max_logging_in
  login_seconds       = var.relay_login_seconds
  upgrades_per_ip     = var.relay_upgrades_per_ip
  session_seconds     = var.relay_session_seconds
  tags                = local.tags
}

module "issuer" {
  source = "../../modules/azure/issuer"

  display_name  = "Platform (${var.environment})"
  redirect_uris = ["${module.site.origin}/"]
  tenant_id     = data.azurerm_client_config.current.tenant_id
}

# The headers are read from the build, which is made once the relay and the issuer have names.
module "site_headers" {
  source = "../../modules/azure/site-headers"

  rule_set_id  = module.site.rule_set_id
  headers_file = "${local.dist}/_headers"
  enabled      = local.published
}

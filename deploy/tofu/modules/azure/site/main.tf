# The static site: an Azure Static Web App. It serves the built files over HTTPS with a
# managed certificate, and the response headers the build asks for are published with the
# files, as `staticwebapp.config.json`, which `site-config.ts` writes from the build's
# `_headers`. The files themselves are uploaded by `stacks/azure/publish.ts`: OpenTofu makes
# the app, not its content.

resource "azurerm_static_web_app" "this" {
  name                = var.name
  resource_group_name = var.resource_group_name
  location            = var.location
  sku_tier            = var.sku_tier
  tags                = var.tags
}

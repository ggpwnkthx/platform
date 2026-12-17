# What every stack says about itself, whatever vendor it is made of. The site is built from
# `site_build`, and the relay and the database are reached at these addresses.

output "platform" {
  description = "The deployment's addresses and the sign-in it uses."
  value = {
    site_origin   = module.site.origin
    relay_url     = module.relay.url
    issuer_url    = module.issuer.issuer_url
    client_id     = module.issuer.client_id
    claim         = module.issuer.claim
    scope         = module.issuer.scope
    database_host = module.database.host
    database_name = module.database.database_name
  }
}

output "site_build" {
  description = "Environment the site is built with: `bun deploy/tofu/build.ts <this directory>`."
  value = {
    PLATFORM_ISSUER        = module.issuer.issuer_url
    PLATFORM_CLIENT_ID     = module.issuer.client_id
    PLATFORM_CLAIM         = module.issuer.claim
    PLATFORM_SCOPE         = module.issuer.scope
    PLATFORM_RELAY_URL     = module.relay.url
    PLATFORM_DATABASE_NAME = module.database.database_name
    # The interface's own timeouts are the server's defaults, so a session that does not set
    # its own meets the same bound either way.
    PLATFORM_STATEMENT_TIMEOUT_MS = tostring(var.statement_timeout_ms)
  }
}

output "resource_group_name" {
  description = "Resource group the deployment is in."
  value       = azurerm_resource_group.this.name
}

output "registry_login_server" {
  description = "Registry the relay's image is pushed to, or null where the image is given."
  value       = try(module.registry[0].login_server, null)
}

output "site_deployment_token" {
  description = "Token that uploads the site's files. `bun deploy/tofu/stacks/azure/publish.ts` puts it in the repository's secrets."
  value       = module.site.deployment_token
  sensitive   = true
}

output "entra_application_object_id" {
  description = "The Entra application the browser signs in to, for consent."
  value       = module.issuer.application_object_id
}

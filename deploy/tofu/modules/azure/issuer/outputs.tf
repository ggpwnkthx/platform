output "issuer_url" {
  description = "The issuer, as the site is built with it and as tokens carry it."
  value       = "https://login.microsoftonline.com/${var.tenant_id}/v2.0"
}

output "client_id" {
  description = "Public client the browser signs in as."
  value       = azuread_application.this.client_id
}

output "claim" {
  description = "Claim that carries the PostgreSQL role's name."
  value       = "upn"
}

output "scope" {
  description = "Scopes the sign-in asks for: an identity, a refresh token, and a token for the database."
  value       = "openid profile offline_access https://ossrdbms-aad.database.windows.net/.default"
}

output "application_object_id" {
  description = "Object ID of the application registration."
  value       = azuread_application.this.object_id
}

output "service_principal_object_id" {
  description = "Object ID of the enterprise application, where consent is granted."
  value       = azuread_service_principal.this.object_id
}

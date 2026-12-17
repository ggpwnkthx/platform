# The issuer of an Azure deployment: Microsoft Entra ID. A flexible server takes an Entra access
# token as the password and checks it against Entra, so the site's issuer is Entra — the
# platform's own issuer signs tokens that server will not accept, and it is not run here.
#
# The application is a public client: the browser signs in with authorization code and PKCE and
# holds no secret. It asks for a token for the database's API, and the claim that names the
# PostgreSQL role is the user's principal name.

resource "azuread_application" "this" {
  display_name     = var.display_name
  sign_in_audience = "AzureADMyOrg"

  public_client {
    redirect_uris = var.redirect_uris
  }

  # The permission the application needs. Declaring it is not consenting to it: a person
  # consents when they first sign in, or an administrator consents for the tenant.
  required_resource_access {
    resource_app_id = var.resource_app_id

    resource_access {
      id   = var.resource_scope_id
      type = "Scope"
    }
  }
}

resource "azuread_service_principal" "this" {
  client_id = azuread_application.this.client_id
}

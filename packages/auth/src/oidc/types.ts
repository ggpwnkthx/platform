/**
 * The one kind of upstream sign-in system: OpenID Connect, which is what a company's identity
 * provider speaks (Entra ID, Google, Okta, Keycloak, another platform issuer).
 */
export interface Settings {
  issuer: string
  clientID: string
  clientSecret: string
  redirectURI: string
  scopes: string[]
  insecureSkipEmailVerified: boolean
  userNameKey: string
  emailKey: string
  preferredUsernameKey: string
}
export interface Provider {
  issuer: string
  authorization_endpoint: string
  token_endpoint: string
  jwks_uri: string
  token_endpoint_auth_methods_supported?: string[]
}
/** What is remembered of a sign-in until the person comes back from the provider. */
export interface Pending {
  nonce: string
  verifier: string
}

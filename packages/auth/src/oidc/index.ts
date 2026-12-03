/**
 * The upstream sign-in system: OpenID Connect, which is what a company's identity provider
 * speaks (Entra ID, Google, Okta, Keycloak, another platform issuer). Its settings, named
 * as Dex's oidc connector names them, decide who a person is.
 */
export { settings } from './settings.ts'
export { start, finish } from './flow.ts'
export type { Pending, Provider, Settings } from './types.ts'

/**
 * A connector's settings, named as Dex's oidc connector names them, decide who a person is:
 *
 *   issuer, clientID, clientSecret     required (clientSecret may be empty for a public client)
 *   redirectURI                        default: <the issuer>/callback
 *   scopes                             default: [openid, profile, email]
 *   insecureSkipEmailVerified          default: false, so an unverified email is refused
 *   insecureAllowHttp                  default: false, so a provider that is not on TLS is refused
 *   userNameKey                        the claim of the name, default: name
 *   claimMapping.email                 default: email
 *   claimMapping.preferred_username    default: preferred_username
 *
 * Every setting there is. Any other is refused: a setting that is not honoured is not set.
 */
import type { ConnectorConfig } from './types.ts'

const KNOWN = new Set(
  'issuer clientID clientSecret redirectURI scopes insecureSkipEmailVerified insecureAllowHttp userNameKey claimMapping'.split(
    ' '
  )
)
const MAPPED = ['email', 'preferred_username']

/** A connector's settings, as they are read. */
export interface Settings {
  issuer: string
  clientID: string
  clientSecret: string
  redirectURI: string
  scopes: string[]
  insecureSkipEmailVerified: boolean
  /** The provider is reached over plain HTTP: said so, never inferred from its address. */
  insecureAllowHttp: boolean
  userNameKey: string
  emailKey: string
  preferredUsernameKey: string
}

export function settings(connector: ConnectorConfig, issuer: string): Settings {
  const c = connector.config
  const problem = (message: string) => new Error(`connector ${connector.id}: ${message}`)
  for (const key of Object.keys(c))
    if (!KNOWN.has(key)) throw problem(`config.${key} is not supported.`)
  const text = (key: string, required = true) => {
    const value = c[key]
    if (typeof value === 'string' && (value || !required)) return value
    if (value === undefined && !required) return ''
    throw problem(`config.${key} ${required ? 'is required' : 'must be text'}.`)
  }
  const mapping = (c.claimMapping ?? {}) as Record<string, unknown>
  if (typeof mapping !== 'object' || Array.isArray(mapping))
    throw problem('config.claimMapping must be a mapping.')
  for (const [key, value] of Object.entries(mapping)) {
    if (!MAPPED.includes(key)) throw problem(`config.claimMapping.${key} is not supported.`)
    if (typeof value !== 'string') throw problem(`config.claimMapping.${key} must be text.`)
  }
  const scopes = c.scopes ?? ['openid', 'profile', 'email']
  if (!Array.isArray(scopes) || scopes.some((s) => typeof s !== 'string'))
    throw problem('config.scopes must list strings.')
  const skip = c.insecureSkipEmailVerified ?? false
  if (typeof skip !== 'boolean')
    throw problem('config.insecureSkipEmailVerified must be true or false.')
  const insecure = c.insecureAllowHttp ?? false
  if (typeof insecure !== 'boolean')
    throw problem('config.insecureAllowHttp must be true or false.')
  const upstream = text('issuer')
  // The keys that sign a provider's ID token are read from the provider, so a provider that is
  // not on TLS is one whose answer anyone on the network may write: an ID token for any address
  // could be forged, and the address is the PostgreSQL role. It is not inferred from the
  // address — it is said, for a provider on a network the deployment trusts.
  let plain = false
  try {
    plain = new URL(upstream).protocol === 'http:'
  } catch {
    throw problem(`config.issuer ${upstream} is not a URL.`)
  }
  if (plain && !insecure)
    throw problem(
      `config.issuer is plain HTTP: the provider's keys would be read over a network that could change them, so its ID tokens could be forged. Use https, or say insecureAllowHttp: true for a provider on a network you trust.`
    )
  return {
    issuer: upstream,
    clientID: text('clientID'),
    clientSecret: text('clientSecret', false),
    redirectURI: text('redirectURI', false) || `${issuer}/callback`,
    scopes: scopes as string[],
    insecureSkipEmailVerified: skip,
    insecureAllowHttp: insecure,
    userNameKey: text('userNameKey', false) || 'name',
    emailKey: (mapping.email as string) || 'email',
    preferredUsernameKey: (mapping.preferred_username as string) || 'preferred_username',
  }
}

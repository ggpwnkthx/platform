/**
 * A connector's settings, named as Dex's oidc connector names them, decide who a person is:
 *
 *   issuer, clientID, clientSecret     required (clientSecret may be empty for a public client)
 *   redirectURI                        default: <the issuer>/callback
 *   scopes                             default: [openid, profile, email]
 *   insecureSkipEmailVerified          default: false, so an unverified email is refused
 *   userNameKey                        the claim of the name, default: name
 *   claimMapping.email                 default: email
 *   claimMapping.preferred_username    default: preferred_username
 *
 * Every setting there is. Any other is refused: a setting that is not honoured is not set.
 */
import type { ConnectorConfig } from './types.ts'

const KNOWN = new Set([
  'issuer',
  'clientID',
  'clientSecret',
  'redirectURI',
  'scopes',
  'insecureSkipEmailVerified',
  'userNameKey',
  'claimMapping',
])
const MAPPED = new Set(['email', 'preferred_username'])

/** A connector's settings, as they are read. */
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
    if (!MAPPED.has(key)) throw problem(`config.claimMapping.${key} is not supported.`)
    if (typeof value !== 'string') throw problem(`config.claimMapping.${key} must be text.`)
  }
  const scopes = c.scopes ?? ['openid', 'profile', 'email']
  if (!Array.isArray(scopes) || scopes.some((s) => typeof s !== 'string'))
    throw problem('config.scopes must list strings.')
  const skip = c.insecureSkipEmailVerified ?? false
  if (typeof skip !== 'boolean')
    throw problem('config.insecureSkipEmailVerified must be true or false.')
  return {
    issuer: text('issuer'),
    clientID: text('clientID'),
    clientSecret: text('clientSecret', false),
    redirectURI: text('redirectURI', false) || `${issuer}/callback`,
    scopes: scopes as string[],
    insecureSkipEmailVerified: skip,
    userNameKey: text('userNameKey', false) || 'name',
    emailKey: (mapping.email as string) || 'email',
    preferredUsernameKey: (mapping.preferred_username as string) || 'preferred_username',
  }
}

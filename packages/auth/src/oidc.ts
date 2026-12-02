/**
 * The one kind of upstream sign-in system: OpenID Connect, which is what a company's identity
 * provider speaks (Entra ID, Google, Okta, Keycloak, another platform issuer). Its settings,
 * named as Dex's oidc connector names them, decide who a person is:
 *
 *   issuer, clientID, clientSecret     required (clientSecret may be empty for a public client)
 *   redirectURI                        default: <the issuer>/callback
 *   scopes                             default: [openid, profile, email]
 *   insecureSkipEmailVerified          default: false, so an unverified email is refused
 *   userNameKey                        the claim of the name, default: name
 *   claimMapping.email                 default: email
 *   claimMapping.preferred_username    default: preferred_username
 *
 * The sign-in is the authorization code flow with PKCE and a nonce, and the ID token is
 * verified against the provider's published keys before anything in it is believed.
 */
import type { ConnectorConfig } from './config.ts'
import { decode, random } from './keys.ts'
import type { Identity } from './server.ts'

interface Settings {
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
interface Provider {
  issuer: string
  authorization_endpoint: string
  token_endpoint: string
  jwks_uri: string
  token_endpoint_auth_methods_supported?: string[]
}
export interface Pending {
  nonce: string
  verifier: string
}

/** Every setting there is. Any other is refused: a setting that is not honoured is not set. */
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

const providers = new Map<string, { at: number; provider: Provider; keys?: JsonWebKey[] }>()

async function getJSON(url: string, init?: RequestInit) {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(10_000) })
  // biome-ignore lint/suspicious/noExplicitAny: a provider's JSON, read field by field below
  const body = (await response.json().catch(() => null)) as Record<string, any> | null
  return { response, body: body ?? {} }
}

async function discover(issuer: string, fresh = false) {
  const cached = providers.get(issuer)
  if (cached && !fresh && Date.now() - cached.at < 3600_000) return cached
  const { response, body } = await getJSON(
    `${issuer.replace(/\/$/, '')}/.well-known/openid-configuration`
  )
  if (!response.ok) throw new Error(`${issuer} has no discovery document (${response.status}).`)
  if (body.issuer !== issuer) throw new Error(`${issuer} calls itself ${body.issuer}.`)
  const entry = {
    at: Date.now(),
    provider: body as Provider,
    keys: undefined as JsonWebKey[] | undefined,
  }
  providers.set(issuer, entry)
  return entry
}

/** Where to send the person, and what to remember until they come back. */
export async function start(
  s: Settings,
  state: string
): Promise<{ url: string; pending: Pending }> {
  const { provider } = await discover(s.issuer)
  const pending = { nonce: random(), verifier: random(32) }
  const challenge = Buffer.from(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pending.verifier))
  ).toString('base64url')
  const url = new URL(provider.authorization_endpoint)
  for (const [key, value] of Object.entries({
    client_id: s.clientID,
    redirect_uri: s.redirectURI,
    response_type: 'code',
    scope: s.scopes.join(' '),
    state,
    nonce: pending.nonce,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  }))
    url.searchParams.set(key, value)
  return { url: url.href, pending }
}

/** Exchanges the code the person came back with, and reads who they are from the ID token. */
export async function finish(
  s: Settings,
  connectorId: string,
  code: string,
  pending: Pending
): Promise<Identity> {
  const { provider } = await discover(s.issuer)
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: s.redirectURI,
    code_verifier: pending.verifier,
  })
  const headers: Record<string, string> = {
    'Content-Type': 'application/x-www-form-urlencoded',
    Accept: 'application/json',
  }
  const methods = provider.token_endpoint_auth_methods_supported ?? ['client_secret_basic']
  if (!s.clientSecret) body.set('client_id', s.clientID)
  else if (methods.includes('client_secret_basic') || !methods.includes('client_secret_post')) {
    const pair = `${encodeURIComponent(s.clientID)}:${encodeURIComponent(s.clientSecret)}`
    headers.Authorization = `Basic ${Buffer.from(pair).toString('base64')}`
  } else {
    body.set('client_id', s.clientID)
    body.set('client_secret', s.clientSecret)
  }
  const { response, body: tokens } = await getJSON(provider.token_endpoint, {
    method: 'POST',
    headers,
    body,
  })
  if (!response.ok || typeof tokens.id_token !== 'string')
    throw new Error(
      `its token endpoint answered ${response.status} ${tokens.error ?? 'with no ID token'}`
    )
  const claims = await verify(tokens.id_token, s)
  if (claims.nonce !== pending.nonce) throw new Error('the ID token is not for this sign-in')
  const email = claims[s.emailKey]
  if (typeof email !== 'string' || !email)
    throw new Error(`the ID token has no ${s.emailKey} claim`)
  const verified = claims.email_verified === true || claims.email_verified === 'true'
  if (!verified && !s.insecureSkipEmailVerified)
    throw new Error(`it has not verified the address ${email}`)
  const text = (key: string) => (typeof claims[key] === 'string' ? (claims[key] as string) : '')
  return {
    connectorId,
    userId: text('sub'),
    username: text(s.userNameKey),
    preferredUsername: text(s.preferredUsernameKey),
    name: text('name') || text(s.userNameKey),
    email,
    emailVerified: true,
    authTime: Math.floor(Date.now() / 1000),
  }
}

const algorithms: Record<
  string,
  { key: RsaHashedImportParams | EcKeyImportParams; verify: RsaPssParams | EcdsaParams | Algorithm }
> = {}
for (const bits of [256, 384, 512]) {
  const hash = `SHA-${bits}`
  algorithms[`RS${bits}`] = {
    key: { name: 'RSASSA-PKCS1-v1_5', hash },
    verify: { name: 'RSASSA-PKCS1-v1_5' },
  }
  algorithms[`PS${bits}`] = {
    key: { name: 'RSA-PSS', hash },
    verify: { name: 'RSA-PSS', saltLength: bits / 8 },
  }
  algorithms[`ES${bits}`] = {
    key: { name: 'ECDSA', namedCurve: `P-${bits === 512 ? 521 : bits}` },
    verify: { name: 'ECDSA', hash },
  }
}

async function verify(token: string, s: Settings): Promise<Record<string, unknown>> {
  const [head, payload, signature] = token.split('.')
  if (!head || !payload || !signature) throw new Error('its ID token is not a JWT')
  const header = decode(head)
  const claims = decode(payload)
  const alg = algorithms[header.alg]
  if (!alg) throw new Error(`its ID token is signed with ${header.alg}, which is not accepted`)
  const kty = header.alg.startsWith('ES') ? 'EC' : 'RSA'
  let jwk: JsonWebKey | undefined
  for (const fresh of [false, true]) {
    const entry = await discover(s.issuer)
    if (fresh || !entry.keys) {
      const { response, body } = await getJSON(entry.provider.jwks_uri)
      if (!response.ok || !Array.isArray(body.keys)) throw new Error('its keys could not be read')
      entry.keys = body.keys
    }
    const keys = entry.keys!.filter((k) => k.kty === kty && (k.use ?? 'sig') === 'sig')
    jwk = header.kid
      ? keys.find((k) => (k as { kid?: string }).kid === header.kid)
      : keys.length === 1
        ? keys[0]
        : undefined
    if (jwk) break
  }
  if (!jwk) throw new Error('its ID token is signed with a key it does not publish')
  const { kty: _, n, e, crv, x, y } = jwk
  const key = await crypto.subtle.importKey(
    'jwk',
    kty === 'RSA' ? { kty, n, e } : { kty, crv, x, y },
    alg.key,
    false,
    ['verify']
  )
  const valid = await crypto.subtle.verify(
    alg.verify,
    key,
    Buffer.from(signature, 'base64url'),
    new TextEncoder().encode(`${head}.${payload}`)
  )
  if (!valid) throw new Error('its ID token signature does not verify')
  const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud]
  if (claims.iss !== s.issuer) throw new Error(`its ID token was issued by ${claims.iss}`)
  if (!audience.includes(s.clientID)) throw new Error('its ID token is for another client')
  if (typeof claims.exp !== 'number' || claims.exp * 1000 < Date.now() - 60_000)
    throw new Error('its ID token has expired')
  return claims
}

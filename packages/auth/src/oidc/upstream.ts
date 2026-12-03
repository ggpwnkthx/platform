/**
 * The sign-in with an upstream provider: the person is sent to it, comes back with a code,
 * and the code is exchanged for an ID token, which is verified before the person in it is
 * believed.
 *
 * The protocol is openid-client's: the provider's discovery document, PKCE, the code
 * exchange and the ID token's signature are its work. What is the platform's own: which
 * provider is chosen, which claim says who the person is, and whether an address the
 * provider has not verified is enough.
 */
import {
  ClientSecretBasic,
  ClientSecretPost,
  Configuration,
  None,
  allowInsecureRequests,
  authorizationCodeGrant,
  buildAuthorizationUrl,
  calculatePKCECodeChallenge,
  clockTolerance,
  discovery,
  enableNonRepudiationChecks,
  randomNonce,
  randomPKCECodeVerifier,
  type ClientAuth,
} from 'openid-client'
import type { Settings } from '../config/connector.ts'
import type { Identity } from '../identity.ts'

/** The signing algorithms an ID token may carry. */
const algorithms = ['RS256', 'RS384', 'RS512', 'PS256', 'PS384', 'PS512', 'ES256', 'ES384', 'ES512']

/** What is remembered of a sign-in until the person comes back from the provider. */
export interface Pending {
  /** The state the provider is to answer with. */
  state: string
  /** The nonce the ID token is to carry. */
  nonce: string
  /** The verifier of the PKCE challenge. */
  verifier: string
}

/** A client that was made, and the settings it was made for. */
interface Known {
  at: number
  config: Configuration
}

/** The clients that were made, one for each set of settings. */
const clients = new Map<string, Known>()

/** How many clients are kept: a connector whose settings changed leaves its old one behind. */
const kept = 32

/** What decides the client: a change of any of these makes another one. */
const fingerprint = (s: Settings) =>
  JSON.stringify([s.issuer, s.clientID, s.clientSecret, s.redirectURI, s.scopes])

/** How the client proves itself, as the provider says it accepts. */
const authenticate = (methods: string[], secret: string): ClientAuth => {
  if (!secret) return None()
  if (methods.includes('client_secret_post') && !methods.includes('client_secret_basic'))
    return ClientSecretPost(secret)
  return ClientSecretBasic(secret)
}

/** The client for a connector: the provider's document is read once, and kept an hour. */
async function clientOf(s: Settings): Promise<Configuration> {
  const id = fingerprint(s)
  const known = clients.get(id)
  if (known && Date.now() - known.at < 3600_000) return known.config
  const server = new URL(s.issuer)
  // A provider that is not on TLS is reached as it is: the platform's own issuer may be
  // plain HTTP behind a proxy that terminates TLS in front of it.
  const insecure = server.protocol === 'http:'
  const metadata = {
    client_secret: s.clientSecret || undefined,
    // The library's type names one algorithm; it takes a list, as the issuer's own code did.
    id_token_signed_response_alg: algorithms as unknown as string,
    [clockTolerance]: 60,
  }
  const found = await discovery(server, s.clientID, metadata, undefined, {
    execute: insecure ? [allowInsecureRequests] : [],
  })
  const methods = found.serverMetadata().token_endpoint_auth_methods_supported ?? []
  const config = new Configuration(
    found.serverMetadata(),
    s.clientID,
    metadata,
    authenticate(methods, s.clientSecret)
  )
  if (insecure) allowInsecureRequests(config)
  // The ID token's signature is verified, as it was before: the platform does not take the
  // provider's word for who the person is.
  enableNonRepudiationChecks(config)
  clients.set(id, { at: Date.now(), config })
  while (clients.size > kept) clients.delete(clients.keys().next().value!)
  return config
}

/** What the provider said, in the issuer's own words. */
function complain(error: unknown): string {
  if (error instanceof Error && 'status' in error && 'error' in error) {
    const { status, error: code } = error as { status: number; error: string }
    return `its token endpoint answered ${status} ${code}`
  }
  return error instanceof Error ? error.message : `${error}`
}

/** The code exchanged for the tokens, and the provider's refusal if there is one. */
async function grant(config: Configuration, url: URL, pending: Pending) {
  try {
    return await authorizationCodeGrant(config, url, {
      expectedState: pending.state,
      expectedNonce: pending.nonce,
      pkceCodeVerifier: pending.verifier,
    })
  } catch (error) {
    throw new Error(complain(error))
  }
}

/** Where the person is sent, and what is remembered until they come back. */
export async function start(
  s: Settings,
  state: string
): Promise<{ url: string; pending: Pending }> {
  const config = await clientOf(s)
  const pending: Pending = { state, nonce: randomNonce(), verifier: randomPKCECodeVerifier() }
  const url = buildAuthorizationUrl(config, {
    redirect_uri: s.redirectURI,
    scope: s.scopes.join(' '),
    state: pending.state,
    nonce: pending.nonce,
    code_challenge: await calculatePKCECodeChallenge(pending.verifier),
    code_challenge_method: 'S256',
  })
  return { url: url.href, pending }
}

/** The provider's answer: the person is who the ID token says they are. */
export async function callback(
  s: Settings,
  connectorId: string,
  url: URL,
  pending: Pending
): Promise<Identity> {
  const tokens = await grant(await clientOf(s), url, pending)
  const claims = tokens.claims()
  if (!claims) throw new Error('its token endpoint answered with no ID token')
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

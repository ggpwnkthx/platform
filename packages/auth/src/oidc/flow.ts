/**
 * The sign-in with an upstream provider: the authorization code flow with PKCE and a nonce.
 * The person is sent to the provider, comes back with a code, and the code is exchanged for
 * an ID token, which is verified before the person in it is believed.
 */
import { random } from '../keys.ts'
import type { Identity } from '../identity.ts'
import { discover, getJSON } from './provider.ts'
import type { Pending, Settings } from './types.ts'
import { verify } from './verify.ts'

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

/** How the client is introduced to the provider's token endpoint. */
function authenticate(s: Settings, methods: string[], body: URLSearchParams) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/x-www-form-urlencoded',
    Accept: 'application/json',
  }
  if (!s.clientSecret) body.set('client_id', s.clientID)
  else if (methods.includes('client_secret_basic') || !methods.includes('client_secret_post')) {
    const pair = `${encodeURIComponent(s.clientID)}:${encodeURIComponent(s.clientSecret)}`
    headers.Authorization = `Basic ${Buffer.from(pair).toString('base64')}`
  } else {
    body.set('client_id', s.clientID)
    body.set('client_secret', s.clientSecret)
  }
  return headers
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
  const methods = provider.token_endpoint_auth_methods_supported ?? ['client_secret_basic']
  const headers = authenticate(s, methods, body)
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

/**
 * The issuer, as a client of it: the sign-in, the tokens, and the pages it asks to be shown.
 *
 * This is the browser's half of the issuer. The site leaves for the issuer with the
 * authorization code and a PKCE challenge, comes back with a code, and exchanges it for the
 * tokens: the access token is the login, which the database checks for itself. The issuer
 * draws no page: it says which page is to be shown and what is on it, and the site draws
 * it — `page` asks the issuer, `answer` answers it.
 *
 * The client is public: it has no secret, and the issuer asks it for PKCE alone.
 */
import * as oidc from 'openid-client'
import type { Configuration } from 'openid-client'
import type { PageState } from './pages/index.ts'

/** What the client must know: where the issuer is, and who the site is. */
export interface Config {
  /** The issuer, exactly as its tokens carry it. */
  issuer: string
  /** The name this site is registered under at the issuer. */
  clientId: string
  /**
   * The scopes the sign-in asks for, space-separated. An issuer that signs the login with its
   * own token answers `openid email`; one whose token is for a service of its own — a managed
   * PostgreSQL that takes the identity service's token as the password — is asked for that
   * service's scope as well, and for `offline_access` to renew it.
   */
  scope?: string
}

/** The tokens the issuer gave. */
export interface Tokens {
  /** The token that is the login: a signed JWT, which the database checks for itself. */
  token: string
  /** The refresh token, when the issuer gave one: it renews the token without a sign-in. */
  refresh?: string
}

/** What the issuer says of an answer to one of its pages. */
export interface Reply {
  /** Whether the answer went through. */
  ok: boolean
  /** Where the browser goes next, when it did. */
  redirect?: string
  /** Why it did not, when it did not. */
  message?: string
}

/** The sign-in this tab began: the verifier and the state, and nothing else. */
const held = 'platform.auth.signin'
const begun = (): { verifier?: string; state?: string } => {
  try {
    return JSON.parse(sessionStorage.getItem(held) ?? '{}') as {
      verifier?: string
      state?: string
    }
  } catch {
    return {}
  }
}

/** The issuer's endpoints, read once for each issuer and client: a renewal asks again otherwise. */
const known = new Map<string, Promise<Configuration>>()
const endpoints = (config: Config) => {
  const key = `${config.issuer}\n${config.clientId}`
  let found = known.get(key)
  if (!found) {
    // A local issuer is plain HTTP; a deployment's is not.
    found = oidc.discovery(new URL(config.issuer), config.clientId, undefined, oidc.None(), {
      execute: config.issuer.startsWith('http://') ? [oidc.allowInsecureRequests] : [],
    })
    known.set(key, found)
    // One that could not be read is not remembered: the next sign-in reads it again.
    found.catch(() => known.delete(key))
  }
  return found
}

/** The signed token among the tokens: a JWT, which the database reads. */
const signed = (
  tokens: { access_token?: string; id_token?: string; refresh_token?: string },
  refresh?: string
): Tokens => {
  const token = [tokens.access_token, tokens.id_token].find((t) => t?.split('.').length === 3)
  if (!token) throw new Error('The issuer returned no signed token.')
  return { token, refresh: tokens.refresh_token ?? refresh }
}

/**
 * Leaves for the issuer: the browser goes to its `/auth`, and comes back to the site with a
 * code. The verifier behind the challenge and the state stay in this tab, so that only the
 * tab that began the sign-in may finish it.
 */
export async function signIn(config: Config): Promise<never> {
  const verifier = oidc.randomPKCECodeVerifier()
  const state = oidc.randomState()
  sessionStorage.setItem(held, JSON.stringify({ verifier, state }))
  location.assign(
    oidc.buildAuthorizationUrl(await endpoints(config), {
      redirect_uri: `${location.origin}/`,
      // `email` puts the claim in the token that names the PostgreSQL role.
      scope: config.scope ?? 'openid email',
      code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
      code_challenge_method: 'S256',
      state,
    }).href
  )
  return new Promise<never>(() => undefined)
}

/**
 * The issuer's answer, when the address carries one: the tokens, or nothing. The code is
 * good once, and the verifier that goes with it is spent with it.
 */
export async function signedIn(config: Config, callback: URL): Promise<Tokens | null> {
  const answer = new URLSearchParams(callback.search)
  if (!answer.has('state') || !(answer.has('code') || answer.has('error'))) return null
  const { verifier, state } = begun()
  sessionStorage.removeItem(held)
  // The tab that began the sign-in finishes it. Without its verifier and state the answer is
  // not this tab's — and a missing state would otherwise be read as no state to check.
  if (!verifier || !state) return null
  const tokens = await oidc.authorizationCodeGrant(await endpoints(config), callback, {
    pkceCodeVerifier: verifier,
    expectedState: state,
  })
  return signed(tokens)
}

/** A new token, from the refresh token: the reader is signed in again without being asked. */
export async function renewed(config: Config, refresh: string): Promise<Tokens> {
  const tokens = await oidc.refreshTokenGrant(await endpoints(config), refresh)
  return signed(tokens, refresh)
}

/**
 * The page the issuer says is to be shown, and what is on it, or nothing when the sign-in
 * is gone: the issuer says so with a 404, and a sign-in that has ended is a state, not a
 * fault.
 */
export async function page(config: Config, handle: string): Promise<PageState | null> {
  const response = await fetch(`${config.issuer}/interaction/${encodeURIComponent(handle)}`, {
    cache: 'no-store',
  })
  if (response.status === 404) return null
  if (!response.ok) throw new Error('The issuer could not be reached. Try again.')
  return (await response.json()) as PageState
}

/** The answer to that page: what the issuer says of it, and where the browser goes next. */
export async function answer(
  config: Config,
  handle: string,
  fields: Record<string, string>
): Promise<Reply> {
  const response = await fetch(`${config.issuer}/interaction/${encodeURIComponent(handle)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(fields),
  })
  return (await response.json()) as Reply
}

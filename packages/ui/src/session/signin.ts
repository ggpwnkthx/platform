import { roleOf } from '@platform/core'
import * as oidc from 'openid-client'
import type { RuntimeConfig } from '../config.ts'

/**
 * The sign-in: authorization code with PKCE against the one configured issuer, as a public
 * client. The token is handed back to the caller, which keeps it in the browser's session
 * storage (`kept.ts`), so that a page loaded again does not end the sign-in; sessionStorage
 * holds the PKCE verifier across the redirect and is cleared when the page returns.
 */
const held = 'platform.signin'
const issuer = (config: RuntimeConfig) =>
  oidc.discovery(new URL(config.issuer), config.clientId, undefined, oidc.None(), {
    // A local issuer is plain HTTP; a deployment's is not.
    execute: config.issuer.startsWith('http://') ? [oidc.allowInsecureRequests] : [],
  })
const redirectUri = () => `${location.origin}/`

/** A sign-in: the token, the role it names, and the refresh token that may renew it. */
export interface Answer {
  token: string
  role: string
  /** The refresh token, when the issuer gave one: it renews the token without a sign-in. */
  refresh?: string
}

/** Leaves for the issuer. The page comes back with its answer in the address. */
export async function signIn(config: RuntimeConfig, returnTo: string): Promise<never> {
  const verifier = oidc.randomPKCECodeVerifier()
  const state = oidc.randomState()
  sessionStorage.setItem(held, JSON.stringify({ verifier, state, returnTo }))
  const address = oidc.buildAuthorizationUrl(await issuer(config), {
    redirect_uri: redirectUri(),
    scope: 'openid email',
    code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
    code_challenge_method: 'S256',
    state,
  })
  location.assign(address.href)
  return new Promise<never>(() => undefined)
}

/** The issuer's answer, when the address carries one: the token, its role, and where to go back to. */
export async function signedIn(config: RuntimeConfig): Promise<Answer | null> {
  const answer = new URLSearchParams(location.search)
  if (!answer.has('state') || !(answer.has('code') || answer.has('error'))) return null
  const { verifier, state, returnTo } = JSON.parse(sessionStorage.getItem(held) ?? '{}')
  sessionStorage.removeItem(held)
  const here = new URL(location.href)
  // The address no longer carries the issuer's answer, and the page asked for is back in it.
  history.replaceState(null, '', `${location.pathname}#${returnTo ?? '/'}`)
  const tokens = await oidc.authorizationCodeGrant(await issuer(config), here, {
    pkceCodeVerifier: verifier,
    expectedState: state,
  })
  return answered(config, tokens)
}

/**
 * A new token, from the refresh token: the reader signs in again without being asked, and
 * the issuer asks their connector again neither.
 */
export async function renewed(config: RuntimeConfig, refresh: string): Promise<Answer> {
  const tokens = await oidc.refreshTokenGrant(await issuer(config), refresh)
  // The issuer may give another refresh token, or none: the one we have is good until it ends.
  return answered(config, tokens, refresh)
}

/** The tokens the issuer gave: the one that is a JWT, the role it names, and the refresh token. */
async function answered(
  config: RuntimeConfig,
  tokens: { access_token?: string; id_token?: string; refresh_token?: string },
  refresh?: string
): Promise<Answer> {
  // PostgreSQL's validator reads a signed token: whichever of the two is one.
  const token = [tokens.access_token, tokens.id_token].find((t) => t?.split('.').length === 3)
  if (!token) throw new Error('The issuer returned no signed token.')
  const role = roleOf(token, config.claim)
  if (!role) throw new Error(`The token names no database role in its ${config.claim} claim.`)
  return { token, role, refresh: tokens.refresh_token ?? refresh }
}

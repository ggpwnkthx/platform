import { roleOf } from '@platform/core'
import * as client from '@platform/auth/client'
import type { RuntimeConfig } from '@platform/core/config'

/**
 * The sign-in: authorization code with PKCE against the one configured issuer, as a public
 * client. The token is handed back to the caller, which keeps it in the browser's session
 * storage (`kept.ts`), so that a page loaded again does not end the sign-in; the issuer's
 * client holds the PKCE verifier across the redirect, and clears it when the page returns.
 */
const held = 'platform.signin'

/** A sign-in: the token, the role it names, and the refresh token that may renew it. */
export interface Answer {
  token: string
  role: string
  /** The refresh token, when the issuer gave one: it renews the token without a sign-in. */
  refresh?: string
}

/** Leaves for the issuer. The page comes back with its answer in the address. */
export async function signIn(config: RuntimeConfig, returnTo: string): Promise<never> {
  sessionStorage.setItem(held, JSON.stringify({ returnTo }))
  return client.signIn(config)
}

/** The issuer's answer, when the address carries one: the token, its role, and where to go back to. */
export async function signedIn(config: RuntimeConfig): Promise<Answer | null> {
  const answer = new URLSearchParams(location.search)
  if (!answer.has('state') || !(answer.has('code') || answer.has('error'))) return null
  const { returnTo } = JSON.parse(sessionStorage.getItem(held) ?? '{}')
  sessionStorage.removeItem(held)
  const here = new URL(location.href)
  // The address no longer carries the issuer's answer, and the page asked for is back in it.
  history.replaceState(null, '', `${location.pathname}#${returnTo ?? '/'}`)
  const tokens = await client.signedIn(config, here)
  if (!tokens) return null
  const role = roleOf(tokens.token, config.claim)
  if (!role) throw new Error(`The token names no database role in its ${config.claim} claim.`)
  return { token: tokens.token, role, refresh: tokens.refresh }
}

/**
 * A new token, from the refresh token: the reader signs in again without being asked, and
 * the issuer asks their connector again neither.
 */
export async function renewed(config: RuntimeConfig, refresh: string): Promise<Answer> {
  const tokens = await client.renewed(config, refresh)
  const role = roleOf(tokens.token, config.claim)
  if (!role) throw new Error(`The token names no database role in its ${config.claim} claim.`)
  return { token: tokens.token, role, refresh: tokens.refresh ?? refresh }
}

/**
 * The sign-in, as the site has it: the code the issuer sent back, the sign-in this tab
 * kept, or a new one.
 *
 * The protocol is the issuer's own client (`@platform/auth/client`): the sign-in, the code,
 * the renewal, and the pages of the issuer. What is here is the site's policy: which
 * sign-in it keeps, and for how long. The platform's own client keeps more (it checks that
 * the token is for this issuer and this client), in `packages/ui/src/session/kept.ts`.
 */
import { renewed, signedIn, signIn, type Tokens } from '@platform/auth/client'
import { expiresAt, roleOf } from '@platform/core'
import type { RuntimeConfig } from '@platform/core/config'

/** The sign-in this tab has: the role, the token, and the refresh token that renews it. */
export interface SignIn {
  role: string
  token: string
  refresh?: string
}

const key = 'sql-terminal.signin'

/** Keeps the sign-in, so that the next page load finds it and does not ask the issuer. */
const remember = (signIn: SignIn) => sessionStorage.setItem(key, JSON.stringify(signIn))

/** Forgets the sign-in: the reader has ended it, or the database has refused it. */
export const forget = () => sessionStorage.removeItem(key)

/** The sign-in that was kept, when it may still be used. */
const remembered = (): SignIn | null => {
  try {
    const raw = sessionStorage.getItem(key)
    if (!raw) return null
    const kept = JSON.parse(raw) as Partial<SignIn>
    if (typeof kept.token !== 'string' || typeof kept.role !== 'string') {
      forget()
      return null
    }
    // A token that has ended may still be renewed with the refresh token beside it.
    if ((expiresAt(kept.token) ?? 0) <= Date.now() && !kept.refresh) {
      forget()
      return null
    }
    return { role: kept.role, token: kept.token, refresh: kept.refresh }
  } catch {
    forget()
    return null
  }
}

/** The tokens the issuer gave: the role they name, and the sign-in they are. */
const named = (config: RuntimeConfig, tokens: Tokens): SignIn => {
  const role = roleOf(tokens.token, config.claim)
  if (!role) throw new Error(`The token names no role in its ${config.claim} claim.`)
  const signIn = { role, token: tokens.token, refresh: tokens.refresh }
  remember(signIn)
  return signIn
}

/**
 * The sign-in this tab has: the one just made, the one kept, or a new one. The browser
 * leaves for the issuer when it has none.
 */
export async function signedInHere(config: RuntimeConfig): Promise<SignIn> {
  // The code the issuer sent back, if the browser has one. The code is good once, and it
  // leaves the address before it is spent, so that a reload does not spend it twice.
  const here = new URL(location.href)
  if (here.searchParams.has('code')) history.replaceState(null, '', '/')
  const tokens = await signedIn(config, here)
  if (tokens) return named(config, tokens)
  const kept = remembered()
  if (kept) {
    // The token has ended: the refresh token renews it, without a sign-in.
    if ((expiresAt(kept.token) ?? 0) <= Date.now() && kept.refresh)
      return named(config, await renewed(config, kept.refresh))
    return kept
  }
  return signIn(config)
}

import { claims, expiresAt, roleOf } from '@platform/core'

/**
 * The sign-in that is kept in the browser, so that loading the page again does not end it,
 * and so that the token may be renewed when it ends.
 *
 * It is the browser's own session storage: it lasts as long as the tab, and no longer, so
 * that a token is not left lying on the disk after the reader has closed the browser. The
 * token is the reader's own login, and it ends when the token says it ends: the issuer
 * gives a refresh token with it, and that renews it without the reader being asked.
 */
export interface Store {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

/** The browser's own store, where there is one: a page, not a test. */
export const browser = (): Store | null =>
  typeof sessionStorage === 'undefined' ? null : sessionStorage

const key = 'platform.kept'

/** A sign-in that is kept: the role it names, the token, and the refresh token. */
export interface Kept {
  /** The role the token names. */
  role: string
  /** The token, when it is still good. */
  token?: string
  /** The refresh token, which may renew the sign-in. */
  refresh?: string
}

/** The issuer and the client a kept sign-in must belong to, and the claim that names the role. */
export interface Belongs {
  issuer: string
  clientId: string
  claim: string
}

/** Keeps the sign-in, so that the next page load finds it. */
export function keep(store: Store, token: string, role: string, refresh?: string): void {
  if (!token || !role) return
  store.setItem(key, JSON.stringify({ token, role, ...(refresh ? { refresh } : {}) }))
}

/** Forgets the sign-in: the reader has ended it, or the database has refused it. */
export function forget(store: Store): void {
  store.removeItem(key)
}

/**
 * The sign-in that is kept, when it may still be used: for this issuer and this client, for
 * the role it names, and before the token ends. A token of another issuer, of another
 * client, or of another role is not this reader's sign-in, and is forgotten.
 *
 * The token may have ended: the refresh token renews it then, and the sign-in goes on.
 */
export function remembered(store: Store, config: Belongs): Kept | null {
  const raw = store.getItem(key)
  if (!raw) return null
  const kept = parse(raw)
  if (!kept) {
    forget(store)
    return null
  }
  const said = claims(kept.token)
  const audience = said.aud
  const audiences = Array.isArray(audience) ? audience : [audience]
  if (
    said.iss !== config.issuer ||
    !audiences.includes(config.clientId) ||
    roleOf(kept.token, config.claim) !== kept.role
  ) {
    forget(store)
    return null
  }
  const ends = expiresAt(kept.token)
  if (ends === null || ends <= Date.now()) {
    // The token has ended: the refresh token renews it, when there is one.
    if (!kept.refresh) {
      forget(store)
      return null
    }
    return { role: kept.role, refresh: kept.refresh }
  }
  return { role: kept.role, token: kept.token, refresh: kept.refresh }
}

/** The sign-in that was kept, as it is written; what is not a sign-in is nothing. */
const parse = (raw: string): { token: string; role: string; refresh?: string } | null => {
  try {
    const kept = JSON.parse(raw) as { token?: unknown; role?: unknown; refresh?: unknown }
    if (typeof kept?.token !== 'string' || typeof kept?.role !== 'string') return null
    return {
      token: kept.token,
      role: kept.role,
      ...(typeof kept.refresh === 'string' && kept.refresh ? { refresh: kept.refresh } : {}),
    }
  } catch {
    return null
  }
}

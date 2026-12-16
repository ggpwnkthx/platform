import {
  type Catalog,
  catalog as readCatalog,
  describe,
  expiresAt,
  type Identity,
  identity as readIdentity,
  indexPresentations,
  type PresentationIndex,
  presentations as readPresentations,
  sqlState,
  VERSION,
  versionMismatch,
} from '@platform/core'
import { type ComponentType, useSyncExternalStore } from 'react'
import { startInPage } from 'virtual:platform-site'
import { loadConfig, type RuntimeConfig } from '@platform/core/config'
import { openSession, type Session } from './connect.ts'
import { browser, forget, keep, remembered } from './kept.ts'
import { settings } from './settings.ts'
import { renewed, signedIn, signIn } from './signin.ts'

/**
 * What the page is told while it waits for something: the words it shows.
 */
export type Say = (words: string) => void

/**
 * The dev mode, which `packages/ui/dev` plugs in through `virtual:platform-site` when the site
 * is served or built with `--mode development`: PostgreSQL inside the page, and the people
 * who may sign in to it. A published build has none, and nothing in `src` knows how it works.
 */
export interface InPage {
  notice: string
  /** What the page says from its first paint, until `resume` says what is being done. */
  starting: string
  /** The person chosen before the page was loaded again, if they may still sign in. */
  resume(say: Say): Promise<string | null>
  /** Opens the person's session, and keeps them for the next load until it is closed. */
  open(role: string, say: Say): Promise<Session>
  /** The sign-in screen's choice of people. */
  Choose: ComponentType<{ onChoose: (role: string) => void }>
}

/**
 * The reader's sign-in: one PostgreSQL login, who PostgreSQL says they are, and the catalog
 * as they may see it. It lives in memory, and the token is kept in the browser's session
 * storage (`kept.ts`), so that loading the page again does not end the sign-in.
 */
export interface Signed {
  db: Session
  identity: Identity
  catalog: Catalog
  presentations: PresentationIndex
}
let config: RuntimeConfig | null = null
let signed: Signed | null = null
/**
 * What the sign-in screen says, and what it says while it waits for a sign-in. Only the
 * dev mode has words for either — PostgreSQL in the page, starting — and a published site
 * waits for nothing it says anything of. Both are taken when the page starts, and not when
 * this module is made: which of the two modules a bundler lays out first is not the
 * interface's to rely on.
 */
let notice: string | null = null
let waiting: string | null = null
let expiry: ReturnType<typeof setTimeout> | undefined
let age = 0
const listeners = new Set<() => void>()
const tell = () => listeners.forEach((listener) => void listener())
const say: Say = (words) => {
  waiting = words
  tell()
}
/** Nothing more is waited for: the page is drawn as it is. */
const said = () => {
  if (waiting === null) return
  waiting = null
  tell()
}
const silent: Say = () => {}
const read = async (db: Session) => {
  const identity = await readIdentity(db)
  const mismatch = versionMismatch(identity.platform_version)
  if (mismatch)
    throw new Error(
      `This database is at version ${identity.platform_version}, ${mismatch} than this interface (${VERSION}). ` +
        (mismatch === 'older'
          ? 'Install the matching version of the platform.'
          : 'Publish the matching interface.')
    )
  const catalog = await readCatalog(db)
  const presentations = indexPresentations(await readPresentations(db))
  // The column each table is known by goes with the catalog, so every name read is that one.
  catalog.display = Object.fromEntries(
    Object.entries(presentations).flatMap(([key, p]) =>
      p.displayColumn ? [[key, p.displayColumn]] : []
    )
  )
  return { db, identity, catalog, presentations }
}
async function enter(role: string, token: string | null, refresh?: string, saying: Say = silent) {
  const previous = signed?.db
  const db = startInPage
    ? await startInPage.open(role, saying)
    : openSession({ ...config!, role, token: token ?? '' })
  try {
    const entered = await read(db)
    // What the reader chose for themself is read with who they are: the page they start on,
    // and the scheme it is drawn in, are theirs from its first paint.
    await settings.load(db, entered.identity.username)
    signed = entered
  } catch (error) {
    void db.close()
    throw error
  }
  // The session that was here is closed: the reader's is the one now.
  void previous?.close()
  notice = null
  // The reader is another one: every query is read again, and not with the rows of the
  // one who was here before.
  age += 1
  // The sign-in is kept, so that the next page load finds it and does not ask the issuer
  // for another one. It is kept only once the database has accepted it.
  const store = browser()
  if (store && token) keep(store, token, role, refresh)
  const ends = token ? expiresAt(token) : null
  // A sign-in ends when its token does: unless it may be renewed, which it may when the
  // issuer gave a refresh token with it.
  if (ends !== null)
    expiry = setTimeout(
      () => void (refresh ? renew() : leave('Your sign-in expired. Sign in again to continue.')),
      Math.min(Math.max(0, ends - Date.now()), 2 ** 31 - 1)
    )
  tell()
}

/**
 * The token is renewed with the refresh token that was kept: the reader signs in again
 * without being asked, and the issuer asks their connector again neither.
 *
 * The token the issuer gives is good once, and the one it was made from may not be used
 * again: a renewal that is tried twice takes the newest one.
 */
async function renew(tries = 3, given?: string) {
  clearTimeout(expiry)
  const store = browser()
  const refresh = given ?? (store ? remembered(store, config!)?.refresh : null)
  if (!refresh) return leave('Your sign-in expired. Sign in again to continue.')
  let newest = refresh
  try {
    const answer = await renewed(config!, refresh)
    newest = answer.refresh ?? refresh
    await enter(answer.role, answer.token, answer.refresh)
  } catch {
    // The issuer may be busy, or the database: try again in a moment, before the sign-in
    // is ended.
    if (tries > 1) {
      expiry = setTimeout(() => void renew(tries - 1, newest), 5000)
      return
    }
    leave('Your sign-in could not be renewed. Sign in again to continue.')
  }
}
function leave(reason?: string) {
  clearTimeout(expiry)
  // A choice that was not written yet is written before the session it is written on
  // closes: the writes are started here, and the session is closed when they are done.
  const written = settings.flush()
  settings.clear()
  const closing = signed?.db
  signed = null
  // The sign-in that was kept is kept no longer: the reader has ended it.
  const store = browser()
  if (store) forget(store)
  // The rows of the one who was here are not the rows of the one who comes.
  age += 1
  notice = reason ?? startInPage?.notice ?? null
  tell()
  // The session is closed when the writes are done — and in any case a moment later, so
  // that a write the database does not answer does not hold the session open.
  const soon = new Promise((resolve) => setTimeout(resolve, 2000))
  void Promise.race([written, soon]).then(() => closing?.close())
}

/** Before anything is drawn: the configuration, and a sign-in that is coming back or kept. */
export async function start() {
  notice = startInPage?.notice ?? null
  waiting = startInPage?.starting ?? null
  try {
    config = await loadConfig()
    if (startInPage) {
      const chosen = await startInPage.resume(say)
      if (chosen) await enter(chosen, null, undefined, say)
      return
    }
    const answer = await signedIn(config)
    if (answer) {
      await enter(answer.role, answer.token, answer.refresh)
      return
    }
    // The issuer has nothing to say: the sign-in that was kept is taken up again, so that
    // a page loaded again does not ask the issuer for a new one.
    const store = browser()
    const kept = store ? remembered(store, config) : null
    if (store && kept) {
      try {
        if (kept.token) await enter(kept.role, kept.token, kept.refresh)
        else if (kept.refresh) {
          // The token has ended: it is renewed with the refresh token, without a sign-in.
          const answer = await renewed(config, kept.refresh)
          await enter(answer.role, answer.token, answer.refresh)
        }
      } catch {
        // The refresh token is no good: the sign-in ends with it.
        forget(store)
        notice = 'Your sign-in could not be renewed. Sign in again to continue.'
      }
    }
  } catch (error) {
    // The database refused the sign-in, so the one that was kept is no good either.
    if (!refused(error)) notice = describe(error).title
  } finally {
    said()
  }
}

export const session = {
  get: () => signed,
  notice: () => notice,
  /** What the page is waiting for, if it is waiting: the words it shows while it does. */
  waiting: () => waiting,
  /** Reads the catalog again: after a change, what PostgreSQL says may be different. */
  async refresh() {
    if (!signed) return
    signed = await read(signed.db)
    age += 1
    tell()
  },
  /**
   * How old the catalog is. Every query's key carries it, so a list is read again after a
   * change, and not read with the columns of the catalog as it was.
   */
  age: () => age,
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => void listeners.delete(listener)
  },
}
export const useSigned = () => useSyncExternalStore(session.subscribe, session.get)
/** What the sign-in screen says while it waits for one: the dev mode's PostgreSQL, starting. */
export const useWaiting = () => useSyncExternalStore(session.subscribe, session.waiting)
/** The sign-in a page inside the frame works with: there is one, or the page is not drawn. */
export const useSession = () => useSigned()!

/** Signs in: to the issuer, or to the person the dev mode offers. */
export async function signInAs(role: string, returnTo = where()) {
  if (!startInPage) return signIn(config!, returnTo)
  try {
    await enter(role, null, undefined, say)
  } catch (error) {
    throw new Error(describe(error).title)
  } finally {
    said()
  }
}

/** The address the reader was on: the sign-in brings them back to it. */
const where = () => (location.hash ? location.hash.slice(1) || '/' : '/')

/** Ends the sign-in. */
export function signOut() {
  leave()
}

/** What the database says about the sign-in, when it refuses one. */
export function refused(error: unknown): boolean {
  if (!sqlState(error)?.startsWith('28')) return false
  leave(`The database refused the sign-in: ${describe(error).title}`)
  return true
}

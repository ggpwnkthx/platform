import { Pool } from '@neondatabase/serverless'
import { broken, type Db, TooMany, transaction } from '@platform/core'
import { fromPg } from '@platform/core/token-client'
import { driverSettings, open, timeouts, TokenClient, type Login } from '@platform/relay/client'

import { zone, zoneStatement } from './settings.ts'

export type { Login }

/** The reader's sign-in, as the pages use it. */
export interface Session extends Db {
  /** Work that must not interleave with anything else: a transaction. */
  exclusive<T>(work: (db: Db) => Promise<T>): Promise<T>
  /**
   * The reader's own statements, on a login of their own that is closed afterwards: in one
   * transaction where `atomic`, and rolled back at the end where `undo` (EXPLAIN ANALYZE).
   */
  own<T>(work: (db: Db) => Promise<T>, how?: Own<T>): Promise<T>
  close(): Promise<void>
}

export interface Own<T = unknown> {
  atomic?: boolean
  /** Whether the work is undone at its end: always, or as what it answered with says. */
  undo?: boolean | ((result: T) => boolean)
}

/** The time zone each login was last told, so that it is told again only when it changes. */
const zoned = new WeakMap<object, string>()

/**
 * Says the reader's time zone to a login, before it works, when it is not the zone the
 * login is in. A zone the server does not know is refused, and the server's own stays: a
 * setting never stands between the reader and their rows.
 */
async function inZone(login: object, db: Db) {
  const chosen = zone()
  if ((zoned.get(login) ?? '') === chosen) return
  zoned.set(login, chosen)
  const { sql, parameters } = zoneStatement(chosen)
  try {
    await db.query(sql, parameters)
  } catch (error) {
    if (broken(error)) throw error
  }
}

/** One login, for as long as the caller keeps it. */
async function connect(login: Login): Promise<Db & { close(): void }> {
  const client = await open({ ...login, applicationName: 'platform-ui' })
  const db = fromPg(client)
  await inZone(client, db).catch(() => undefined)
  return { ...db, close: () => void client.end().catch(() => undefined) }
}

/**
 * The logins a sign-in keeps: opened when they are needed, a second one when two things
 * happen at once, thrown away when the server closes them or a session is left in limbo.
 */
export function openSession(login: Login): Session {
  const pool = new Pool({
    ...driverSettings({ ...login, applicationName: 'platform-ui' }),
    max: 2,
    idleTimeoutMillis: 60000,
  })
  pool.Client = TokenClient
  pool.on('error', () => undefined)
  // Every login the pool opens says the timeouts, once it is open.
  pool.on('connect', (client: { query(text: string): Promise<unknown> }) => {
    void timeouts(client, login.statementTimeoutMs ?? 15000).catch(() => undefined)
  })
  const withClient = async <T>(work: (db: Db) => Promise<T>): Promise<T> => {
    const client = await pool.connect()
    let spoiled = false
    try {
      const db = fromPg(client)
      await inZone(client, db)
      return await work(db)
    } catch (error) {
      // A statement that answered with too much is still answering: its login is thrown away.
      spoiled = broken(error) || error instanceof TooMany
      throw error
    } finally {
      client.release(spoiled)
    }
  }
  /**
   * A statement that reads. The relay ends a session when its lifetime is over, and the read
   * that was in flight is lost with it: another session is opened and the read is asked again.
   * Nothing is written this way — a write goes through `exclusive` or `own`, which are never
   * asked again.
   */
  const reading = async <T>(work: (db: Db) => Promise<T>): Promise<T> => {
    try {
      return await withClient(work)
    } catch (error) {
      if (!broken(error)) throw error
      return await withClient(work)
    }
  }
  return {
    query: (text, params) => reading((db) => db.query(text, params)),
    exclusive: withClient,
    async own(work, how = {}) {
      const db = await connect(login)
      try {
        return how.atomic || how.undo
          ? await transaction(db, () => work(db), how.undo)
          : await work(db)
      } finally {
        db.close()
      }
    },
    close: () => pool.end().catch(() => undefined),
  }
}

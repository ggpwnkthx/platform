import { type Extensions, PGlite } from '@electric-sql/pglite'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { type Db, ident } from '@platform/core'
import { fromPglite, pgliteParsers } from '@platform/core/pglite'
import type { Session } from '../src/session/connect.ts'
import type { InPage, Say } from '../src/session/session.ts'
import { zone, zoneStatement } from '../src/session/settings.ts'
import { choose, type Person } from './Choose.tsx'

/**
 * The dev mode: PostgreSQL 18 inside the page (PGlite), installed with the real installer and
 * the SQL files the site's folder applies, with the PGlite extensions the site gives it. The
 * page is the identity provider here: choosing a person makes the one session theirs, and
 * every grant, row policy and trigger applies to them as it would on a server. It is never part of a published build: `vite.ts` imports it
 * in the development mode alone, and nothing in `src` may import it (biome.json).
 *
 * The build installs the same SQL once, under Node, and keeps the database as a file the
 * page loads: a page that finds none installs the SQL itself, which takes longer.
 *
 * Starting takes a while the first time, so the page is told what is being done as it goes:
 * `say` is what the sign-in screen shows while it waits.
 */
export function inPage(
  files: string[],
  extensions: Extensions = {},
  /** Where the build keeps the database it installed, as the page addresses that path. */
  built?: string
): InPage {
  const prefix = 'platform-dev-'
  const starting = 'Starting PostgreSQL in this page'
  const silent: Say = () => {}
  // Words are of no use if the work that follows takes the thread before they are drawn,
  // and the installing does: each step waits for a frame before it begins.
  const drawn = () =>
    new Promise<void>((done) => {
      // A tab in the background is given no frame: it goes on when the moment has passed.
      const moment = setTimeout(done, 100)
      requestAnimationFrame(() => {
        clearTimeout(moment)
        setTimeout(done)
      })
    })
  const boot = async (say: Say) => {
    say(starting)
    await drawn()
    // What is installed names the database, so a change to any of it starts a fresh one.
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(files.join('\0')))
    const key =
      prefix +
      [...new Uint8Array(digest)]
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
        .slice(0, 32)
    // The site's own extensions are PGlite's to load; `CREATE EXTENSION` in its SQL installs them.
    const options = { parsers: pgliteParsers, extensions: { btree_gist, ...extensions } }
    /**
     * The database the build installed, asked for by the name of the key this page made of
     * its SQL, and kept in this page's own storage. Nothing, where the build left none or
     * left one that is not what was asked for: a host answers a file it has not with the
     * page's own document, which is not a database and is not given to PGlite to find out.
     */
    const fromBuilt = async () => {
      if (!built) return null
      try {
        const response = await fetch(new URL(`${key}.gz`, new URL(built, location.href)))
        if (!response.ok) return null
        const database = await response.blob()
        const magic = new Uint8Array(await database.slice(0, 2).arrayBuffer())
        if (magic[0] !== 0x1f || magic[1] !== 0x8b) return null
        return await PGlite.create(`idb://${key}`, { ...options, loadDataDir: database })
      } catch (error) {
        console.warn(`The database the build made was not loaded: ${error}`)
        return null
      }
    }
    const held = await indexedDB.databases().catch(() => [])
    const kept = held.some((one) => one.name?.endsWith(`/${key}`))
    // A database this SQL made before is opened as it is. One that is not there is made from
    // the file the build left of the same SQL, where the build left one; with no such file
    // the page installs the SQL itself.
    const loaded = kept ? null : await fromBuilt()
    const pg =
      loaded ?? (await PGlite.create(`idb://${key}`, options).catch(() => PGlite.create(options)))
    for (const { name } of held)
      if (name?.includes(`/${prefix}`) && !name.endsWith(`/${key}`)) indexedDB.deleteDatabase(name)
    const found = await pg.query<{ found: boolean }>(
      `SELECT to_regclass('platform.installation') IS NOT NULL AS found`
    )
    if (!found.rows[0]?.found) {
      say('Installing the platform and the site')
      await drawn()
      await pg.transaction(async (tx) => void (await tx.exec(files.join('\n'))))
    }
    // The people who may sign in are the roles that may: read once, as the server's own user.
    say('Finding who may sign in')
    await drawn()
    const people = await pg.query<Person>(
      `SELECT r.rolname::text AS role,
              coalesce(nullif(concat_ws(', ',
                (SELECT 'owns ' || string_agg(n.nspname, ' and ' ORDER BY 1) FROM pg_namespace n WHERE n.nspowner = r.oid),
                CASE WHEN r.rolcreaterole THEN 'administers roles' END,
                (SELECT 'is in ' || string_agg(g.rolname, ', ' ORDER BY 1) FROM pg_auth_members m
                   JOIN pg_roles g ON g.oid = m.roleid WHERE m.member = r.oid AND g.rolname !~ '^platform_')), ''),
                'in no group') AS note
         FROM pg_roles r
        WHERE r.rolcanlogin AND NOT r.rolsuper AND pg_has_role(r.oid, 'platform_users', 'MEMBER')
        ORDER BY r.rolcreaterole DESC, 1`
    )
    return { pg, people: people.rows }
  }
  let booted: ReturnType<typeof boot> | null = null
  const start = (say: Say) => {
    booted ??= boot(say)
    return booted
  }
  // There is one session for everyone, so everything takes its turn on it: the work of one
  // who has left finishes, and puts their role back, before the next one's session begins.
  let turn: Promise<unknown> = Promise.resolve()
  const inTurn = <T>(work: () => Promise<T>) => {
    const result = turn.then(work)
    turn = result.catch(() => undefined)
    return result
  }
  const people = async (say: Say = silent) => (await start(say)).people
  // The one session is in one time zone: the reader's, said again when it is another's.
  let zoned = ''
  // The person chosen is kept for the tab's next load, until their session is closed.
  const chosenKey = 'platform.dev.person'
  return {
    notice: 'PostgreSQL runs inside this page, with the site installed. Choose who to be.',
    starting,
    Choose: choose(() => people()),
    async resume(say) {
      // PostgreSQL is up before anyone is offered, chosen or not: the page says what it is
      // doing while it starts, and the people are there when it is over.
      const { people } = await start(say)
      const chosen = sessionStorage.getItem(chosenKey)
      return chosen && people.some((p) => p.role === chosen) ? chosen : null
    },
    async open(role, say): Promise<Session> {
      const { pg } = await start(say)
      say(`Signing in as ${role}`)
      const become = async () => {
        await pg.query('RESET SESSION AUTHORIZATION')
        await pg.query(`SET SESSION AUTHORIZATION ${ident(role)}`)
        const chosen = zone()
        if (chosen === zoned) return
        zoned = chosen
        const { sql, parameters } = zoneStatement(chosen)
        // A zone PostgreSQL does not know is refused, and the server's own stays.
        await pg.query(sql, parameters).catch(() => undefined)
      }
      await inTurn(become)
      sessionStorage.setItem(chosenKey, role)
      const db: Db = fromPglite(pg)
      let open = true
      const exclusive = <T>(work: (db: Db) => Promise<T>) =>
        inTurn(async () => {
          if (!open) throw new Error(`${role} has signed out.`)
          await become()
          return work(db)
        })
      // The reader's own statements leave nothing of their session behind, as a login of their
      // own would not: a statement that left the session someone else's is undone and refused,
      // and DISCARD ALL clears settings, SET ROLE, prepared statements and temporary tables.
      // It is not a full boundary: one DO block may become the superuser and switch back.
      // Every statement of the reader's is in a transaction here already: one that is undone
      // is never committed.
      const own: Session['own'] = (work, how = {}) =>
        exclusive(async (one) => {
          await pg.query('BEGIN')
          try {
            const result = await work(one)
            const still = await pg.query<{ ok: boolean }>(
              `SELECT session_user = $1 AND current_setting('is_superuser') = 'off' AS ok`,
              [role]
            )
            if (!still.rows[0]?.ok)
              throw Object.assign(
                new Error(`${role} may not become another role's session: nothing was kept.`),
                {
                  code: '42501',
                }
              )
            const undone = typeof how.undo === 'function' ? how.undo(result) : how.undo
            if (!undone) await pg.query('COMMIT')
            return result
          } finally {
            await pg.query('ROLLBACK')
            await pg.query('DISCARD ALL')
            zoned = ''
            await pg.query(`SET SESSION AUTHORIZATION ${ident(role)}`)
          }
        })
      return {
        query: (text, params) => exclusive((one) => one.query(text, params)),
        exclusive,
        own,
        close: async () => {
          open = false
          sessionStorage.removeItem(chosenKey)
        },
      }
    },
  }
}

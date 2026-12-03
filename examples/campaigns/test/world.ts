import { PGlite } from '@electric-sql/pglite'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { setDefaultTimeout } from 'bun:test'
import { extensions } from '../dev/pglite.ts'
import { type Db, ident } from '@platform/core'
import { fromPglite, pgliteParsers } from '@platform/core/pglite'

// The world is installed in a PostgreSQL of its own, in memory, and that installation is
// the slow part of these tests: on a loaded machine it takes longer than the five seconds
// a test is given, and the hook is what is left waiting.
setDefaultTimeout(30_000)

const text = (path: string) => Bun.file(new URL(`../../../${path}`, import.meta.url)).text()

/**
 * The campaigns example installed in a PostgreSQL of its own, in memory, as a deployment
 * installs it: the migration, then the example's own SQL files, in the order the site
 * lists them, and then the people the dev mode is given (`pgliteSql`).
 */
export async function world() {
  const pg = await PGlite.create({
    parsers: pgliteParsers,
    extensions: { btree_gist, ...extensions },
  })
  const db = fromPglite(pg)
  for (const file of [
    'packages/core/migrations/0001_platform.sql',
    'examples/campaigns/sql/roles.sql',
    'examples/campaigns/sql/campaigns.sql',
    'examples/campaigns/sql/audiences.sql',
    'examples/campaigns/sql/places.sql',
    'examples/campaigns/sql/measurement.sql',
    'examples/campaigns/sql/views.sql',
    'examples/campaigns/sql/demo.sql',
    'examples/campaigns/dev/people.sql',
  ])
    await pg.exec(await text(file))
  /** PGlite holds one session: become a person the way the dev mode does. */
  const as = async (role: string): Promise<Db> => {
    await pg.query('RESET SESSION AUTHORIZATION')
    await pg.query(`SET SESSION AUTHORIZATION ${ident(role)}`)
    return db
  }
  // PGlite's RESET SESSION AUTHORIZATION does not give the session back to the user it
  // was opened by, so the one it was opened as is named here and set again.
  const opened = ((await pg.query(`SELECT session_user::text AS name`)).rows[0] as { name: string })
    .name
  const root = async (): Promise<Db> => {
    await pg.query(`SET SESSION AUTHORIZATION ${ident(opened)}`)
    return db
  }
  return { pg, db, as, root }
}

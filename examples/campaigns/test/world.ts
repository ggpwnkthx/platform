import { PGlite } from '@electric-sql/pglite'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import site from '../platform.json'
import { type Db, ident } from '@platform/core'
import { fromPglite, pgliteParsers } from '@platform/core/pglite'

/**
 * The time a test that installs the world is given. The installation is the slow part of
 * these tests — on a loaded machine it takes longer than the five seconds a test is given
 * by default — and Bun takes the default from the file that is registering the tests: a
 * call made here, or in a preload, holds for the first file of a run and no other. So each
 * file that installs the world says `setDefaultTimeout(worldTimeout)` itself.
 */
export const worldTimeout = 30_000

const inSite = (path: string) => new URL(`../${path}`, import.meta.url)

/**
 * The campaigns example installed in a PostgreSQL of its own, in memory, as a deployment
 * installs it: the migration, then the example's own SQL files, in the order the site
 * lists them, and then what PostgreSQL in the page is given (`pglite`): its extensions, and
 * the example people.
 */
export async function world() {
  const { extensions } = await import(inSite(site.pglite.extensions).href)
  const pg = await PGlite.create({
    parsers: pgliteParsers,
    extensions: { btree_gist, ...extensions },
  })
  const db = fromPglite(pg)
  for (const file of [
    new URL('../../../packages/core/migrations/0001_platform.sql', import.meta.url),
    new URL('../../../packages/core/migrations/0002_workflow.sql', import.meta.url),
    new URL('../../../packages/core/migrations/0003_settings.sql', import.meta.url),
    new URL('../../../packages/core/migrations/0004_dashboards.sql', import.meta.url),
    new URL('../../../packages/core/migrations/0005_dashboard_widgets.sql', import.meta.url),
    new URL('../../../packages/core/migrations/0006_jobs.sql', import.meta.url),
    ...[...site.sql, ...site.pglite.sql].map(inSite),
  ])
    await pg.exec(await Bun.file(file).text())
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

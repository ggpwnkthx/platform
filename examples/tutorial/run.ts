/**
 * How the tutorial example is run: the platform's own stack, against a real PostgreSQL, the
 * platform's issuer, and the relay between them. `bun run dev tutorial` reads this.
 *
 * It is the campaigns run on ports of its own, so that the two can run side by side. The
 * people of the page (`dev/people.sql`) are not given to the server: its one person is the
 * administrator, who makes everyone else on the Roles page — and the tutorial says so where
 * it would have shown the page's own members.
 */
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Run } from '../../scripts/example.ts'

const dir = import.meta.dirname
const repository = join(dir, '../..')

/** The site's port: the dev server serves the interface here. */
const sitePort = Number(process.env.PLATFORM_DEV_PORT ?? 5174)
/** PostgreSQL's port on the host loopback. */
const postgresPort = Number(process.env.PLATFORM_DEV_PGPORT ?? 5433)
/** The issuer's port: it is a service of its own, in PostgreSQL's network namespace. */
const issuerPort = 5557
/** The relay's port: the browser opens its session here. */
const relayPort = 8082

/** The site's origin: https, and the one origin the relay admits. */
const origin = `https://app.localhost:${sitePort}`
/** The issuer, exactly as its tokens carry it and as PostgreSQL is told it. */
const issuer = `http://localhost:${issuerPort}`

/** The administrator: the one who may make roles, and the one the site is for. */
export const admin =
  process.env.PLATFORM_ADMIN ||
  `${spawnSync('git', ['config', 'user.email'], { cwd: repository }).stdout ?? ''}`.trim()

/** The site's own SQL, in the order platform.json names it. */
const folder = JSON.parse(readFileSync(join(dir, 'platform.json'), 'utf8')) as { sql?: string[] }

const run: Run = {
  dir,
  name: 'tutorial',
  database: 'platform',
  ports: { postgres: postgresPort, issuer: issuerPort, relay: relayPort, site: sitePort },
  origin,
  issuer,
  postgres: { network: 'publish', port: 5432 },
  sql: [
    { file: join(repository, 'packages/core/migrations/0001_platform.sql') },
    { file: join(repository, 'packages/core/migrations/0002_workflow.sql') },
    { file: join(repository, 'packages/core/migrations/0003_settings.sql') },
    { file: join(repository, 'packages/core/migrations/0004_dashboards.sql') },
    { file: join(repository, 'packages/core/migrations/0005_dashboard_widgets.sql') },
    { file: join(repository, 'packages/core/migrations/0006_jobs.sql') },
    ...(folder.sql ?? []).map((file) => ({ file: join(dir, file) })),
    { file: join(repository, 'deploy/sql/administrator.sql') },
  ],
  admin,
  issuerService: { kind: 'image', pages: '/sign-in.html' },
  site: { kind: 'dev' },
  signIn: { url: origin, who: admin },
}
export default run

/**
 * How the SQL terminal example is run: an issuer of its own, a database of its own, and
 * the relay between them. `bun run dev:terminal` reads this.
 *
 * The example is a deployment of its own: it is not the platform's site, it is not the
 * platform's database, and its issuer is a service of its own, with a configuration of its
 * own (`issuer.ts`). What it shares with the platform is the relay and the two packages.
 *
 * The site is files: `vite build` writes them into `.dist`, and a file server serves them,
 * as a CDN does. The relay admits https origins alone, so the files are served over TLS.
 */
import { join } from 'node:path'
import type { Run } from '../../scripts/example.ts'

/** The site's own port: the files are served here, over TLS. */
export const sitePort = 5443
/** The issuer's port: it is a service of its own, and the browser reaches it here. */
export const issuerPort = 5445
/** The relay's port: the browser opens its session here. */
export const relayPort = 5444
/** PostgreSQL's port on the host: the container shares the host's network. */
export const postgresPort = 55432

/** The site's origin: where the files are, and the one origin the relay admits. */
export const origin = `https://localhost:${sitePort}`
/** The issuer, exactly as its tokens carry it and as PostgreSQL is told it. */
export const issuer = `http://localhost:${issuerPort}`

/** The name the site is registered under at the issuer. */
export const clientId = 'sql-terminal'
/** The one database a session may open. */
export const database = 'terminal'
/** The one person: their account at the issuer, and the PostgreSQL role of the same name. */
export const role = 'terminal@example.test'
/** That account's password. */
export const password = 'platform'

const dir = import.meta.dirname

const run: Run = {
  dir,
  name: 'sql-terminal',
  database,
  ports: { postgres: postgresPort, issuer: issuerPort, relay: relayPort, site: sitePort },
  origin,
  issuer,
  clientId,
  // The container shares the host's network: the issuer is a service of the host's own, and
  // PostgreSQL reaches it at the address it names. It listens on the host's loopback alone.
  postgres: { network: 'host', port: postgresPort },
  // The one person, and the role of their name. The role has no password: only a token
  // from the issuer opens it.
  sql: [{ file: join(dir, 'sql/role.sql') }],
  variables: { role },
  issuerService: { kind: 'process', config: join(dir, 'issuer.ts') },
  site: { kind: 'files' },
  notes: `Open the relay first, and accept the browser's warning about the certificate at it:

  https://localhost:${relayPort}/health   the relay, which answers ok

Then the site, and accept the warning about its certificate as well:

  ${origin}/         sign in as ${role}, password ${password}

Ctrl+C stops everything and removes the database.`,
}
export default run

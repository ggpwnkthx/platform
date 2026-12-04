/**
 * `bun run dev:terminal`: the site, and the two services it talks to.
 *
 * The site is files: `vite build` writes them into `.dist`, and a file server serves them, as
 * a CDN does. The issuer (@platform/auth) and the relay (@platform/relay) are services of
 * their own, each with its own configuration, and the site knows nothing of them but their
 * addresses, which its `config.json` carries.
 */
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  clientId,
  database,
  issuer,
  origin,
  password,
  postgresPort,
  relay,
  relayPort,
  role,
  sitePort,
} from './config.ts'
import { startPostgres } from './postgres.ts'

const repository = join(import.meta.dirname, '../../..')
/** The example itself: the site, and the build that writes it. */
const example = join(import.meta.dirname, '..')
/** The issuer's storage: a SQLite file, so that its signing key outlives a restart. */
const work = mkdtempSync(join(tmpdir(), 'platform-sql-terminal-'))
process.on('exit', () => rmSync(work, { recursive: true, force: true }))

/** The processes this script started, stopped in the reverse order when it is stopped. */
const children: ReturnType<typeof spawn>[] = []
let stopping = false
const stop = async (code: number) => {
  if (stopping) return
  stopping = true
  for (const child of children.toReversed()) child.kill('SIGTERM')
  await Bun.sleep(300)
  process.exit(code)
}
process.on('SIGINT', () => void stop(130))
process.on('SIGTERM', () => void stop(143))

/** A service of the platform's own, with the configuration it is given. */
const start = (label: string, command: string[], env: Record<string, string> = {}) => {
  const child = spawn(command[0]!, command.slice(1), {
    cwd: repository,
    stdio: 'inherit',
    env: { ...process.env, ...env },
  })
  children.push(child)
  child.on('exit', (code) => {
    if (stopping) return
    console.error(`${label} exited${code ? ` with code ${code}` : ''}.`)
    void stop(code || 1)
  })
  return child
}

/** The site: the files a CDN would serve. The build knows where the issuer and the relay are. */
const build = async () => {
  const child = spawn(process.execPath, ['--bun', 'run', '--cwd', example, 'vite', 'build'], {
    cwd: repository,
    stdio: 'inherit',
    env: {
      ...process.env,
      PLATFORM_ISSUER: issuer,
      PLATFORM_CLIENT_ID: clientId,
      PLATFORM_RELAY_URL: relay,
      PLATFORM_DATABASE_NAME: database,
    },
  })
  const code = await new Promise<number | null>((done) => child.on('exit', done))
  if (code) throw new Error(`The site did not build (exit code ${code}).`)
}

// The scaffolding: a PostgreSQL that trusts the issuer, and the certificates every listener
// of this run serves.
const { ca, cert, key } = await startPostgres()

// The site: files, and nothing else.
await build()

// The issuer: a service of its own, with its own configuration.
start(
  'The issuer',
  [
    process.execPath,
    join(repository, 'packages/auth/src/main.ts'),
    'serve',
    join(import.meta.dirname, 'issuer.ts'),
  ],
  { AUTH_STORAGE_FILE: join(work, 'auth.db') }
)

// The relay: a service of its own, with its own settings.
start('The relay', [process.execPath, join(repository, 'packages/relay/src/server.ts')], {
  // The one database a session may open. PGHOST is a name in PostgreSQL's certificate,
  // and PGSSLROOTCERT the authority that signed it.
  PGHOST: 'localhost',
  PGPORT: `${postgresPort}`,
  PGDATABASE: database,
  PGSSLROOTCERT: ca,
  // The site's exact origin. A WebSocket from any other is refused.
  RELAY_ORIGINS: origin,
  // The relay's own listener, which is always TLS.
  RELAY_PORT: `${relayPort}`,
  RELAY_TLS_CERT: cert,
  RELAY_TLS_KEY: key,
  // Without this the relay also serves its metrics, on 127.0.0.1:9091.
  RELAY_METRICS_BIND: 'off',
})

// The site: the files, served as a CDN would serve them. It is TLS, because the relay
// admits HTTPS origins alone.
start(
  'The site',
  [
    process.execPath,
    join(repository, 'deploy/cdn/serve.ts'),
    join(example, '.dist'),
    `${sitePort}`,
  ],
  { PLATFORM_TLS_CERT: cert, PLATFORM_TLS_KEY: key }
)

// The issuer takes a moment to start, and the browser may arrive before it is ready.
for (let tries = 0; tries < 60; tries++) {
  const ready = await fetch(`${issuer}/healthz`)
    .then((answer) => answer.ok)
    .catch(() => false)
  if (ready) break
  await Bun.sleep(250)
}

console.log(`
Open the relay first, and accept the browser's warning about the certificate at it:

  https://localhost:${relayPort}/health   the relay, which answers ok

Then the site, and accept the warning about its certificate as well:

  ${origin}/         sign in as ${role}, password ${password}

Ctrl+C stops everything and removes the database.
`)

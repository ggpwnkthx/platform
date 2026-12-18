/**
 * `bun run dev [example]`: an example against a real stack on this machine. PostgreSQL and
 * the issuer run in containers, the relay runs here, and the site signs in with the issuer
 * and reaches PostgreSQL through the relay, as a published site does. `bun run dev:ui` is
 * the campaigns example's dev mode alone, with PostgreSQL inside the page.
 *
 * The example is named on the command line (`bun run dev sql-terminal`). What the run is —
 * the addresses, the database, the services — is in the example's own file,
 * `examples/<name>/run.ts`, and this script is the engine they all share. The example
 * says which of the two shapes it is:
 *
 *   the interface    a dev server (Vite), over TLS: the relay takes https origins alone.
 *                    It carries /pg on to the relay, so the site's own origin is the
 *                    relay's address.
 *   the files        a build (`vite build`) and a file server, as a CDN serves them.
 *
 * The certificates are made once, by deploy/compose/certs.sh, in `.dev/certs`: trust its
 * `ca.crt` in the browser, or accept the warning once. Everything else is made new on
 * every start and thrown away on every stop.
 *
 * SIGINT or SIGTERM stops the site, the relay, the issuer and then PostgreSQL, and exits.
 *
 *   PLATFORM_ADMIN         The administrator's role, as the issuer names them. Default: git's
 *                          user.email.
 *   PLATFORM_CONTAINER     podman or docker. Default: podman when it is installed.
 *   PLATFORM_DEV_PASSWORD  The password of every account. Default: platform.
 *   PLATFORM_PG_CRON       0 leaves pg_cron, the job scheduler, out of the example's database.
 *                          Default: 1.
 *
 * The ports are the example's own: `PLATFORM_DEV_PGPORT` and `PLATFORM_DEV_PORT` are read
 * by the campaigns example, which is the one that shares the machine's PostgreSQL.
 */
import { type ChildProcess, spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import type { Run } from './example.ts'

const repository = join(import.meta.dirname, '..')
const state = join(repository, '.dev')
const certs = join(state, 'certs')
/** A file of the repository, or of the machine: the paths an example names are either. */
const path = (file: string) => (isAbsolute(file) ? file : join(repository, file))

/** The example to run: `bun run dev sql-terminal`. Its own file says what the run is. */
const name = process.argv[2] ?? 'campaigns'
const file = join(repository, 'examples', name, 'run.ts')
if (!existsSync(file)) {
  console.error(`There is no example named ${name}: ${file} is not there.`)
  process.exit(1)
}
const { default: example } = (await import(file)) as { default: Run }

const engine = process.env.PLATFORM_CONTAINER ?? (Bun.which('podman') ? 'podman' : 'docker')
const image = 'platform-postgres:local'
// The issuer is the image the Compose stack builds, so the two are never different.
const authImage = 'platform-auth:local'
const postgres = `platform-dev-${example.name}-postgres`
const auth = `platform-dev-${example.name}-auth`
// PostgreSQL's socket directory, shared with the issuer, which signs in there without a
// password.
const socket = `platform-dev-${example.name}-socket`
const password = process.env.PLATFORM_DEV_PASSWORD ?? 'platform'
const admin = example.admin ?? ''
// The scheduler, which the server preloads unless this says otherwise.
const cron = (process.env.PLATFORM_PG_CRON ?? '1') === '1'

const run = (args: string[], input?: string) => {
  const done = spawnSync(engine, args, {
    input,
    stdio: [input ? 'pipe' : 'ignore', 'pipe', 'pipe'],
  })
  return { ok: done.status === 0, out: `${done.stdout ?? ''}`, err: `${done.stderr ?? ''}` }
}
const must = (args: string[], input?: string) => {
  const done = run(args, input)
  if (!done.ok) throw new Error(`${engine} ${args[0]} failed:\n${done.err || done.out}`)
  return done.out
}
const psql = (args: string[], input?: string, database = example.database) =>
  must(['exec', '-i', postgres, 'psql', '-XAtq', '-U', 'postgres', '-d', database, ...args], input)

if (!Bun.which(engine)) {
  console.error(`${engine} is not installed. Use \`bun run dev:ui\` for PostgreSQL in the page.`)
  process.exit(1)
}
if (example.admin !== undefined && !admin) {
  console.error('Name the administrator: set PLATFORM_ADMIN, or git config user.email.')
  process.exit(1)
}
if (example.issuerService.kind === 'image' && example.admin === undefined) {
  console.error(
    'The issuer of the image is the platform’s own: the example must name an administrator.'
  )
  process.exit(1)
}

// The processes this script started, stopped in the reverse order: the site first.
const children: ChildProcess[] = []
/** The issuer of a process keeps its signing key in a file, which is thrown away with the run. */
let storage: string | null = null
let stopping: Promise<void> | null = null
const stop = (code: number) => {
  stopping ??= (async () => {
    for (const child of children.toReversed()) {
      if (child.exitCode !== null || child.signalCode !== null) continue
      const exited = new Promise((resolve) => child.once('exit', resolve))
      child.kill('SIGTERM')
      await Promise.race([exited, Bun.sleep(5000)])
    }
    console.log('Stopping the issuer and PostgreSQL …')
    run(['stop', '--time', '10', auth])
    // The image stops PostgreSQL with SIGINT, a fast shutdown: sessions end, nothing is lost.
    run(['stop', '--time', '30', postgres])
    run(['volume', 'rm', '--force', socket])
    if (storage) rmSync(storage, { recursive: true, force: true })
    process.exit(code)
  })()
  return stopping
}
process.on('SIGINT', () => void stop(130))
process.on('SIGTERM', () => void stop(143))
const start = (label: string, command: string[], env: Record<string, string>, input?: string) => {
  const child = spawn(command[0]!, command.slice(1), {
    cwd: repository,
    stdio: [input === undefined ? 'ignore' : 'pipe', 'inherit', 'inherit'],
    env: { ...process.env, ...env },
  })
  if (input !== undefined) child.stdin?.end(input)
  child.on('exit', (code) => {
    if (stopping) return
    console.error(`${label} exited${code ? ` with code ${code}` : ''}.`)
    void stop(code || 1)
  })
  children.push(child)
  return child
}
const until = async (what: string, ready: () => Promise<boolean> | boolean) => {
  for (let tries = 0; tries < 120; tries++) {
    if (await ready()) return
    await Bun.sleep(500)
  }
  throw new Error(`${what} did not become ready.`)
}

try {
  // The image, from the deployment's own files: the layers are cached, so this is quick after
  // the first time, and a change to deploy/images/postgres is picked up.
  console.log(`Building ${image} …`)
  const build = spawnSync(
    engine,
    ['build', '-t', image, join(repository, 'deploy/images/postgres')],
    {
      stdio: ['ignore', 'ignore', 'inherit'],
    }
  )
  if (build.status !== 0) throw new Error(`${engine} build failed.`)
  if (example.issuerService.kind === 'image') {
    console.log(`Building ${authImage} …`)
    const authBuild = spawnSync(
      engine,
      [
        'build',
        '--target',
        'auth',
        '-t',
        authImage,
        '-f',
        join(repository, 'deploy/images/Dockerfile'),
        repository,
      ],
      { stdio: ['ignore', 'ignore', 'inherit'] }
    )
    if (authBuild.status !== 0) throw new Error(`${engine} build of the issuer failed.`)
  }

  // The certificates: one authority, and one certificate for every name the stack answers on.
  // OpenSSL is the image's, so the host needs none.
  const openssl = (script: string) =>
    run([
      'run',
      '--rm',
      '--entrypoint',
      'sh',
      '--volume',
      `${state}:/state`,
      '--volume',
      `${join(repository, 'deploy/compose/certs.sh')}:/certs.sh:ro`,
      image,
      '-c',
      script,
    ])
  mkdirSync(state, { recursive: true })
  if (!existsSync(join(certs, 'server.crt'))) {
    // A folder without its certificate is one an earlier start did not finish.
    rmSync(certs, { recursive: true, force: true })
    const made = openssl('sh /certs.sh /state/certs')
    if (!made.ok) throw new Error(`deploy/compose/certs.sh failed:\n${made.err}`)
  }
  if (!openssl('openssl x509 -checkend 86400 -noout -in /state/certs/server.crt').ok)
    throw new Error(`The certificates in ${certs} expire within a day: remove the folder.`)

  // Containers left by a run that did not stop cleanly are this script's own: they go.
  run(['rm', '--force', '--time', '5', auth])
  run(['rm', '--force', '--time', '10', postgres])
  run(['volume', 'rm', '--force', socket])
  console.log(`Starting PostgreSQL on 127.0.0.1:${example.ports.postgres} …`)
  const database = [
    'run',
    '--detach',
    '--rm',
    '--name',
    postgres,
    '--volume',
    `${certs}:/etc/certs:ro`,
    '--volume',
    `${socket}:/var/run/postgresql`,
    '--env',
    `POSTGRES_DB=${example.database}`,
    '--env',
    'POSTGRES_USER=postgres',
    '--env',
    `PLATFORM_OIDC_ISSUER=${example.issuer}`,
    '--env',
    'PLATFORM_TLS_CERT=/etc/certs/server.crt',
    '--env',
    'PLATFORM_TLS_KEY=/etc/certs/server.key',
    '--env',
    `PLATFORM_PG_CRON=${cron ? 1 : 0}`,
  ]
  if (example.postgres.network === 'host') {
    // The container shares the host's network: PostgreSQL listens on the host's loopback,
    // and the issuer, a service of the host's own, is at the address it names.
    database.push('--network', 'host')
    database.push('--env', `PGPORT=${example.postgres.port}`)
    database.push(image)
    database.push('postgres', '-c', 'listen_addresses=127.0.0.1')
  } else {
    // The port is published on the host's loopback. The issuer, which shares PostgreSQL's
    // network namespace, is published beside it: PostgreSQL and the browser reach it at
    // the same address.
    database.push('--publish', `127.0.0.1:${example.ports.postgres}:${example.postgres.port}`)
    if (example.issuerService.kind === 'image')
      database.push('--publish', `127.0.0.1:${example.ports.issuer}:${example.ports.issuer}`)
    database.push(image)
  }
  must(database)

  // The cluster's first start runs a server on its socket alone; the real one listens.
  await until('PostgreSQL', () => {
    if (!run(['inspect', postgres]).ok) throw new Error('PostgreSQL exited before it was ready.')
    const probe = run([
      'exec',
      postgres,
      'psql',
      '-XAtq',
      '-U',
      'postgres',
      '-d',
      example.database,
      '-c',
      `SELECT current_setting('listen_addresses') <> ''`,
    ])
    return probe.ok && probe.out.trim() === 't'
  })

  // The database: the site's SQL, in the order the example names it, as one transaction:
  // the sample's deferred constraints need it. The administrator is given as
  // `deployment.admin`, for the SQL that asks who may make roles.
  const statements = example.sql.map((sql) =>
    'text' in sql ? sql.text : readFileSync(path(sql.file), 'utf8')
  )
  console.log(`Installing ${statements.length} SQL files …`)
  const variables = { ...example.variables }
  if (example.admin !== undefined) variables.admin = admin
  const given = Object.entries(variables).flatMap(([key, value]) => ['-v', `${key}=${value}`])
  psql(
    ['-1', '-v', 'ON_ERROR_STOP=1', ...given, '-f', '-'],
    [
      ...(example.admin !== undefined
        ? [`SELECT set_config('deployment.admin', :'admin', false) \\g /dev/null`]
        : []),
      ...statements,
    ].join('\n')
  )

  // The scheduler: its extension, and who may schedule, after the installer's roles are made.
  if (cron)
    psql(
      ['-1', '-v', 'ON_ERROR_STOP=1', '-f', '-'],
      readFileSync(join(repository, 'deploy/images/postgres/sql/pg_cron.sql'), 'utf8')
    )

  // The issuer: the image the Compose stack builds, or a service of the example's own.
  console.log(`Starting the issuer at ${example.issuer} …`)
  if (example.issuerService.kind === 'image') {
    // The issuer's storage: a schema of its own in this database, which nobody else is
    // granted. Its role's search_path names it, and the issuer makes its tables there when
    // it starts. What may be managed of it is the `identity` schema (deploy/images/auth/manage.sql).
    psql(
      ['-v', 'ON_ERROR_STOP=1'],
      `CREATE ROLE auth LOGIN;
       GRANT CONNECT ON DATABASE ${example.database} TO auth;
       CREATE SCHEMA auth AUTHORIZATION auth;
       ALTER ROLE auth SET search_path = auth;`
    )
    // The issuer sends the browser to the site's own sign-in page, which the dev server
    // serves (deploy/images/auth/config.ts).
    must([
      'run',
      '--detach',
      '--rm',
      '--name',
      auth,
      '--network',
      `container:${postgres}`,
      '--volume',
      `${socket}:/var/run/postgresql`,
      // The working tree's issuer and site, over the image's copies.
      '--volume',
      `${join(repository, 'packages/auth/src')}:/app/src:ro`,
      '--volume',
      `${join(repository, 'deploy/images/auth/config.ts')}:/etc/auth/config.ts:ro`,
      '--env',
      `AUTH_ISSUER=${example.issuer}`,
      '--env',
      `AUTH_HTTP_PORT=${example.ports.issuer}`,
      '--env',
      `PLATFORM_PUBLIC_ORIGIN=${example.origin}`,
      '--env',
      'AUTH_POSTGRES_HOST=/var/run/postgresql',
      '--env',
      'AUTH_POSTGRES_SSLMODE=disable',
      // The accounts are rows of the issuer's `passwords` table, kept by the sync below.
      '--env',
      'AUTH_PASSWORD_DB=1',
      // The dev server serves the sign-in page as a document of its own.
      '--env',
      `AUTH_PAGES_PATH=${example.issuerService.pages}`,
      authImage,
    ])
  } else {
    // A service of its own, with a configuration of its own: it keeps its signing key in
    // a file, which is thrown away with the run.
    storage = mkdtempSync(join(tmpdir(), 'platform-'))
    start(
      'The issuer',
      [
        'bun',
        join(repository, 'packages/auth/src/main.ts'),
        'serve',
        path(example.issuerService.config),
      ],
      { AUTH_STORAGE_FILE: join(storage, 'auth.db') }
    )
  }
  await until('The issuer', async () => {
    if (example.issuerService.kind === 'image' && !run(['inspect', auth]).ok)
      throw new Error('The issuer exited before it was ready.')
    const answer = await fetch(`http://127.0.0.1:${example.ports.issuer}/healthz`)
      .then((response) => response.ok)
      .catch(() => false)
    return answer
  })

  if (example.issuerService.kind === 'image') {
    // The issuer has made its tables: the administrator may manage them on the site's pages.
    psql(
      ['-1', '-v', 'ON_ERROR_STOP=1', ...given, '-f', '-'],
      [
        `SELECT set_config('deployment.admin', :'admin', false) \\g /dev/null`,
        readFileSync(join(repository, 'deploy/images/auth/manage.sql'), 'utf8'),
      ].join('\n')
    )

    // Every login role of the platform's is given an account. Removing one, or any other, is
    // the administrator's, on the Accounts page. psql's \watch runs this every two seconds.
    start(
      'The account sync',
      [engine, 'exec', '-i', postgres, 'psql', '-XAtq', '-U', 'postgres', '-d', example.database],
      {},
      [
        `\\set hash '${await Bun.password.hash(password, 'bcrypt')}'`,
        `WITH people AS (
           SELECT rolname::text AS email FROM pg_roles
            WHERE rolcanlogin AND NOT rolsuper AND pg_has_role(oid, 'platform_users', 'MEMBER')),
         added AS (
           INSERT INTO auth.passwords (email, hash, username, user_id)
           SELECT lower(email), :'hash', split_part(email, '@', 1), md5(lower(email))
             FROM people ON CONFLICT (email) DO NOTHING RETURNING email)
         SELECT 'Sign-in: ' || email || ' may sign in' FROM added`,
        '\\watch 2',
        '',
      ].join('\n')
    )
  }

  // The relay: a service of its own, with its own settings.
  start('The relay', ['bun', 'packages/relay/src/server.ts'], {
    PGHOST: 'localhost',
    PGPORT: `${example.ports.postgres}`,
    PGDATABASE: example.database,
    PGSSLROOTCERT: join(certs, 'ca.crt'),
    // The site's exact origin. A WebSocket from any other is refused.
    RELAY_ORIGINS: example.origin,
    // The relay's own listener, which is always TLS.
    RELAY_PORT: `${example.ports.relay}`,
    RELAY_TLS_CERT: join(certs, 'server.crt'),
    RELAY_TLS_KEY: join(certs, 'server.key'),
    // Without this the relay also serves its metrics, on 127.0.0.1:9091.
    RELAY_METRICS_BIND: 'off',
  })

  // The site: the dev server, or the files a CDN would serve.
  if (example.site.kind === 'dev') {
    // The interface without PostgreSQL in the page: the mode named `server` (see vite.ts).
    start(
      'The interface',
      [
        'bun',
        '--bun',
        'run',
        '--cwd',
        example.dir,
        'vite',
        '--mode',
        'server',
        '--port',
        `${example.ports.site}`,
        '--strictPort',
      ],
      {
        PLATFORM_ISSUER: example.issuer,
        PLATFORM_DEV_RELAY: `https://localhost:${example.ports.relay}`,
        PLATFORM_DEV_TLS_CA: join(certs, 'ca.crt'),
        PLATFORM_DEV_TLS_CERT: join(certs, 'server.crt'),
        PLATFORM_DEV_TLS_KEY: join(certs, 'server.key'),
        // Vite clears the screen when it is ready: who signs in is printed after, in place of
        // its addresses (see vite.ts).
        ...(example.signIn
          ? {
              PLATFORM_DEV_SIGN_IN: JSON.stringify({
                url: example.signIn.url,
                admin: example.signIn.who,
                password,
              }),
            }
          : {}),
      }
    )
  } else {
    // The files: `vite build` writes them, and a file server serves them, as a CDN does.
    const build = spawn('bun', ['--bun', 'run', '--cwd', example.dir, 'vite', 'build'], {
      cwd: repository,
      stdio: 'inherit',
      env: {
        ...process.env,
        PLATFORM_ISSUER: example.issuer,
        PLATFORM_RELAY_URL: `wss://localhost:${example.ports.relay}`,
        PLATFORM_DATABASE_NAME: example.database,
        // The name the site is registered under at the issuer: the one the issuer's
        // configuration knows.
        ...(example.clientId ? { PLATFORM_CLIENT_ID: example.clientId } : {}),
      },
    })
    const code = await new Promise<number | null>((done) => build.on('exit', done))
    if (code) throw new Error(`The site did not build (exit code ${code}).`)
    start(
      'The site',
      [
        'bun',
        join(repository, 'deploy/images/site/serve.ts'),
        join(example.dir, '.dist'),
        `${example.ports.site}`,
      ],
      { PLATFORM_TLS_CERT: join(certs, 'server.crt'), PLATFORM_TLS_KEY: join(certs, 'server.key') }
    )
  }

  console.log(
    `PostgreSQL's socket: ${engine} exec -it ${postgres} psql -U postgres ${example.database}`
  )
  if (example.notes) console.log(example.notes)
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  await stop(1)
}

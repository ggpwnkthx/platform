/**
 * `bun run dev`: the site against a real stack on this machine. PostgreSQL and the issuer
 * (packages/auth) run in containers, the relay runs here, and the interface's dev server signs
 * in with the issuer and reaches PostgreSQL through the relay, as a published site does. `bun run dev:ui` is the
 * dev mode alone, with PostgreSQL inside the page.
 *
 *   https://app.localhost:5173  the interface (Vite, over TLS: the relay takes https origins
 *                               alone), which carries /pg on to the relay
 *   http://localhost:5556       the issuer, in PostgreSQL's network namespace, as in the Compose stack;
 *                               on localhost because Entra ID takes http callbacks there alone
 *   https://localhost:8081      the relay, `bun run relay`
 *   127.0.0.1:5432              PostgreSQL over TLS, the deployment's own image (deploy/postgres)
 *
 * The certificates are made once, by deploy/compose/certs.sh, in `.dev/certs`: trust its
 * `ca.crt` in the browser, or accept the warning once. Everything else is made new on every
 * start and thrown away on every stop.
 *
 * The server is given the site's SQL without the example people of the page (`pgliteSql`):
 * its one person is the administrator, PLATFORM_ADMIN or else `git config user.email`, who
 * makes everyone else (deploy/sql/administrator.sql gives them CREATEROLE).
 *
 * The issuer keeps its storage in the schema `auth` of the same database, reached through the
 * server's socket, for its login has no password. The administrator manages the issuer on
 * the site's own pages, through the views of the `identity` schema (deploy/auth/manage.sql):
 * its identity providers, its applications and its accounts. While this runs, every login
 * role of the platform's is given an account with the one development password below, so a
 * role made on the Roles page may sign in a moment later. The PostgreSQL logins have no
 * password: over the network only a token from the issuer opens one, and the container's own
 * socket is the operator's way in:
 *
 *   podman exec -it platform-dev-postgres psql -U postgres platform
 *
 * The issuer is the Compose stack's image (the root Dockerfile's `auth`) with its
 * configuration, deploy/auth/config.ts, but the working tree's packages/auth and site folder
 * mounted over the image's copies: its pages are the site's, as its platform.json says
 * (`auth`), in the theme written from the site's interface theme (packages/ui/site-theme.ts).
 * The issuer reads them when it starts: restart `bun run dev` to see a change.
 *
 * SIGINT or SIGTERM stops the interface, the relay, the issuer and then PostgreSQL, and exits.
 *
 *   PLATFORM_ADMIN         The administrator's role, as the issuer names them. Default: git's
 *                          user.email.
 *   PLATFORM_CONTAINER     podman or docker. Default: podman when it is installed.
 *   PLATFORM_DEV_PASSWORD  The password of every account. Default: platform.
 *   PLATFORM_DEV_PGPORT    PostgreSQL's port on the host loopback. Default: 5432.
 *   PLATFORM_DEV_PORT      The interface's port. Default: 5173.
 */
import { type ChildProcess, spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { writeAuthTheme } from '../packages/ui/site-theme.ts'

const repository = join(import.meta.dirname, '..')
const siteDir = join(repository, 'examples/campaigns')
const state = join(repository, '.dev')
const certs = join(state, 'certs')
const engine = process.env.PLATFORM_CONTAINER ?? (Bun.which('podman') ? 'podman' : 'docker')
const image = 'platform-postgres:local'
// The issuer is the image the Compose stack builds, so the two are never different.
const authImage = 'platform-auth:local'
const postgres = 'platform-dev-postgres'
const auth = 'platform-dev-auth'
// PostgreSQL's socket directory, shared with the issuer, which signs in there without a password.
const socket = 'platform-dev-socket'
const pgPort = process.env.PLATFORM_DEV_PGPORT ?? '5432'
const uiPort = process.env.PLATFORM_DEV_PORT ?? '5173'
const authPort = '5556'
const relayPort = '8081'
const password = process.env.PLATFORM_DEV_PASSWORD ?? 'platform'
const issuer = `http://localhost:${authPort}`
const origin = `https://app.localhost:${uiPort}`
const admin =
  process.env.PLATFORM_ADMIN ||
  `${spawnSync('git', ['config', 'user.email'], { cwd: repository }).stdout ?? ''}`.trim()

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
const psql = (args: string[], input?: string, database = 'platform') =>
  must(['exec', '-i', postgres, 'psql', '-XAtq', '-U', 'postgres', '-d', database, ...args], input)

if (!Bun.which(engine)) {
  console.error(`${engine} is not installed. Use \`bun run dev:ui\` for PostgreSQL in the page.`)
  process.exit(1)
}
if (!admin) {
  console.error('Name the administrator: set PLATFORM_ADMIN, or git config user.email.')
  process.exit(1)
}

// The processes this script started, stopped in the reverse order: the interface first.
const children: ChildProcess[] = []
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
  // the first time, and a change to deploy/postgres is picked up.
  console.log(`Building ${image} …`)
  const build = spawnSync(engine, ['build', '-t', image, join(repository, 'deploy/postgres')], {
    stdio: ['ignore', 'ignore', 'inherit'],
  })
  if (build.status !== 0) throw new Error(`${engine} build failed.`)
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
      join(repository, 'Dockerfile'),
      repository,
    ],
    { stdio: ['ignore', 'ignore', 'inherit'] }
  )
  if (authBuild.status !== 0) throw new Error(`${engine} build of the issuer failed.`)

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
  console.log(`Starting PostgreSQL on 127.0.0.1:${pgPort} …`)
  must([
    'run',
    '--detach',
    '--rm',
    '--name',
    postgres,
    // The issuer shares this network namespace: its port is published here, and the issuer,
    // localhost, is this namespace's loopback, for the validator as for the browser.
    '--publish',
    `127.0.0.1:${pgPort}:5432`,
    '--publish',
    `127.0.0.1:${authPort}:${authPort}`,
    '--volume',
    `${certs}:/etc/certs:ro`,
    '--volume',
    `${socket}:/var/run/postgresql`,
    '--env',
    'POSTGRES_DB=platform',
    '--env',
    'POSTGRES_USER=postgres',
    '--env',
    `PLATFORM_OIDC_ISSUER=${issuer}`,
    '--env',
    'PLATFORM_TLS_CERT=/etc/certs/server.crt',
    '--env',
    'PLATFORM_TLS_KEY=/etc/certs/server.key',
    image,
  ])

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
      'platform',
      '-c',
      `SELECT current_setting('listen_addresses') <> ''`,
    ])
    return probe.ok && probe.out.trim() === 't'
  })

  // The platform and the site, in the order platform.json names them, as one transaction: the
  // sample's deferred constraints need it. Its `pgliteSql`, the page's people, is not for here:
  // the administrator makes the people, so they are given the deployment's bootstrap
  // (deploy/sql/administrator.sql), which lets them make roles and admit them to the platform.
  const folder = JSON.parse(readFileSync(join(siteDir, 'platform.json'), 'utf8')) as {
    sql?: string[]
  }
  const files = [
    join(repository, 'migrations/0001_platform.sql'),
    ...(folder.sql ?? []).map((file) => join(siteDir, file)),
    join(repository, 'deploy/sql/administrator.sql'),
  ]
  console.log(`Installing ${files.length} SQL files …`)
  psql(
    ['-1', '-v', 'ON_ERROR_STOP=1', '-v', `admin=${admin}`, '-f', '-'],
    [
      `SELECT set_config('deployment.admin', :'admin', false) \\g /dev/null`,
      ...files.map((f) => readFileSync(f, 'utf8')),
    ].join('\n')
  )

  // The issuer's storage: a schema of its own in this database, which nobody else is granted.
  // Its role's search_path names it, and the issuer makes its tables there when it starts.
  // What may be managed of it is the `identity` schema (deploy/auth/manage.sql).
  psql(
    ['-v', 'ON_ERROR_STOP=1'],
    `CREATE ROLE auth LOGIN;
     GRANT CONNECT ON DATABASE platform TO auth;
     CREATE SCHEMA auth AUTHORIZATION auth;
     ALTER ROLE auth SET search_path = auth;`
  )

  // The sign-in pages' theme, from the site's interface theme: the issuer serves it from the
  // site's folder (deploy/auth/config.ts), as the Compose stack's does from its build.
  await writeAuthTheme(siteDir)
  console.log(`Starting the issuer at ${issuer} …`)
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
    `${join(repository, 'packages/auth/web')}:/app/web:ro`,
    '--volume',
    `${join(repository, 'deploy/auth/config.ts')}:/etc/auth/config.ts:ro`,
    '--volume',
    `${siteDir}:/srv/site:ro`,
    '--env',
    `AUTH_ISSUER=${issuer}`,
    '--env',
    `AUTH_HTTP_PORT=${authPort}`,
    '--env',
    `PLATFORM_PUBLIC_ORIGIN=${origin}`,
    '--env',
    'AUTH_POSTGRES_HOST=/var/run/postgresql',
    '--env',
    'AUTH_POSTGRES_SSLMODE=disable',
    // The accounts are rows of the issuer's `passwords` table, kept by the sync below.
    '--env',
    'AUTH_PASSWORD_DB=1',
    authImage,
  ])
  await until('The issuer', async () => {
    if (!run(['inspect', auth]).ok) throw new Error('The issuer exited before it was ready.')
    const answer = await fetch(`http://127.0.0.1:${authPort}/healthz`)
      .then((response) => response.ok)
      .catch(() => false)
    return answer
  })

  // The issuer has made its tables: the administrator may manage them on the site's pages.
  psql(
    ['-1', '-v', 'ON_ERROR_STOP=1', '-v', `admin=${admin}`, '-f', '-'],
    [
      `SELECT set_config('deployment.admin', :'admin', false) \\g /dev/null`,
      readFileSync(join(repository, 'deploy/auth/manage.sql'), 'utf8'),
    ].join('\n')
  )

  // Every login role of the platform's is given an account. Removing one, or any other, is
  // the administrator's, on the Accounts page. psql's \watch runs this every two seconds.
  start(
    'The account sync',
    [engine, 'exec', '-i', postgres, 'psql', '-XAtq', '-U', 'postgres', '-d', 'platform'],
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
  start('The relay', ['bun', 'packages/relay/src/server.ts'], {
    PGHOST: 'localhost',
    PGPORT: pgPort,
    PGDATABASE: 'platform',
    PGSSLROOTCERT: join(certs, 'ca.crt'),
    RELAY_ORIGINS: origin,
    RELAY_TLS_CERT: join(certs, 'server.crt'),
    RELAY_TLS_KEY: join(certs, 'server.key'),
    RELAY_PORT: relayPort,
    RELAY_METRICS_BIND: 'off',
  })
  console.log(`PostgreSQL's socket: ${engine} exec -it ${postgres} psql -U postgres platform`)
  // The interface without PostgreSQL in the page: the mode named `server` (see vite.ts).
  start(
    'The interface',
    [
      'bun',
      '--bun',
      'run',
      '--cwd',
      siteDir,
      'vite',
      '--mode',
      'server',
      '--port',
      uiPort,
      '--strictPort',
    ],
    {
      PLATFORM_ISSUER: issuer,
      PLATFORM_DEV_RELAY: `https://localhost:${relayPort}`,
      PLATFORM_DEV_TLS_CA: join(certs, 'ca.crt'),
      PLATFORM_DEV_TLS_CERT: join(certs, 'server.crt'),
      PLATFORM_DEV_TLS_KEY: join(certs, 'server.key'),
      // Vite clears the screen when it is ready: who signs in is printed after, in place of
      // its addresses (see vite.ts).
      PLATFORM_DEV_SIGN_IN: JSON.stringify({ url: `${origin}/`, admin, password }),
    }
  )
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  await stop(1)
}

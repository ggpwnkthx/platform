/**
 * `bun run dev`: the site against a real stack on this machine. PostgreSQL and Dex run in
 * containers, the relay runs here, and the interface's dev server signs in with Dex and
 * reaches PostgreSQL through the relay, as a published site does. `bun run dev:ui` is the
 * dev mode alone, with PostgreSQL inside the page.
 *
 *   https://app.localhost:5173  the interface (Vite, over TLS: the relay takes https origins
 *                               alone), which carries /pg on to the relay
 *   http://localhost:5556       Dex, in PostgreSQL's network namespace, as in the Compose stack;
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
 * Dex keeps its storage in the schema `dex` of the same database, reached through the
 * server's socket, for its login has no password. The administrator manages Dex on the
 * site's own pages, through the views of the `identity` schema (deploy/dex/manage.sql): its
 * identity providers, its applications and its accounts. While this runs, every login role
 * of the platform's is given a Dex account with the one development password below, so a
 * role made on the Roles page may sign in a moment later. The PostgreSQL logins have no
 * password: over the network only a token from Dex opens one, and the container's own
 * socket is the operator's way in:
 *
 *   podman exec -it platform-dev-postgres psql -U postgres platform
 *
 * Dex's pages are the site's, as its platform.json says (`dex`): each file of its `web` folder
 * is mounted over Dex's own at the same path, as the Compose stack's image copies them, and
 * its name, theme, logo and `extra` are the configuration's `frontend`. Dex reads them when it
 * starts: restart `bun run dev` to see a change.
 *
 * SIGINT or SIGTERM stops the interface, the relay, Dex and then PostgreSQL, and exits.
 *
 *   PLATFORM_ADMIN         The administrator's role, as Dex names them. Default: git's user.email.
 *   PLATFORM_CONTAINER     podman or docker. Default: podman when it is installed.
 *   PLATFORM_DEV_PASSWORD  The Dex password of every account. Default: platform.
 *   PLATFORM_DEV_PGPORT    PostgreSQL's port on the host loopback. Default: 5432.
 *   PLATFORM_DEV_PORT      The interface's port. Default: 5173.
 */
import { type ChildProcess, spawn, spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'

const repository = join(import.meta.dirname, '..')
const siteDir = join(repository, 'examples/campaigns')
const state = join(repository, '.dev')
const certs = join(state, 'certs')
const engine = process.env.PLATFORM_CONTAINER ?? (Bun.which('podman') ? 'podman' : 'docker')
const image = 'platform-postgres:local'
// Dex is the image the Compose stack builds on, so the two are never different versions.
const dexImage = /(ghcr\.io\/dexidp\/dex\S+)/.exec(
  readFileSync(join(repository, 'deploy/compose/compose.yaml'), 'utf8')
)?.[1]
const postgres = 'platform-dev-postgres'
const dex = 'platform-dev-dex'
// PostgreSQL's socket directory, shared with Dex, which signs in there without a password.
const socket = 'platform-dev-socket'
const pgPort = process.env.PLATFORM_DEV_PGPORT ?? '5432'
const uiPort = process.env.PLATFORM_DEV_PORT ?? '5173'
const dexPort = '5556'
const relayPort = '8081'
const password = process.env.PLATFORM_DEV_PASSWORD ?? 'platform'
const issuer = `http://localhost:${dexPort}`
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
if (!dexImage) throw new Error('deploy/compose/compose.yaml names no Dex image.')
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
    console.log('Stopping Dex and PostgreSQL …')
    run(['stop', '--time', '10', dex])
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
  run(['rm', '--force', '--time', '5', dex])
  run(['rm', '--force', '--time', '10', postgres])
  run(['volume', 'rm', '--force', socket])
  console.log(`Starting PostgreSQL on 127.0.0.1:${pgPort} …`)
  must([
    'run',
    '--detach',
    '--rm',
    '--name',
    postgres,
    // Dex shares this network namespace: its port is published here, and the issuer,
    // localhost, is this namespace's loopback, for the validator as for the browser.
    '--publish',
    `127.0.0.1:${pgPort}:5432`,
    '--publish',
    `127.0.0.1:${dexPort}:${dexPort}`,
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
    dex?: {
      web?: string
      name?: string
      theme?: string
      logo?: string
      extra?: Record<string, string>
    }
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

  // Dex's storage: a schema of its own in this database, which nobody else is granted. Dex
  // has no setting for a schema, so its role's search_path names it, and its tables are
  // made there. What may be managed of it is the `identity` schema (deploy/dex/manage.sql).
  psql(
    ['-v', 'ON_ERROR_STOP=1'],
    `CREATE ROLE dex LOGIN;
     GRANT CONNECT ON DATABASE platform TO dex;
     CREATE SCHEMA dex AUTHORIZATION dex;
     ALTER ROLE dex SET search_path = dex;`
  )

  const yaml = (value: string) => JSON.stringify(value)
  // Dex's pages: the platform's password form, then each file of the site's `web` folder over
  // Dex's own at the same path (a mount for each, for a folder would hide the rest of Dex's).
  const web = folder.dex?.web ? join(siteDir, folder.dex.web) : null
  const webFiles = web
    ? readdirSync(web, { recursive: true, encoding: 'utf8' })
        .map((file) => [file, join(web, file)] as const)
        .filter(([, path]) => statSync(path).isFile())
    : []
  const pages = new Map([
    ['templates/password.html', join(repository, 'deploy/dex/password.html.tmpl')],
    ...webFiles,
  ])
  const theme = folder.dex?.theme ?? 'light'
  if (!['light', 'dark'].includes(theme) && !(web && existsSync(join(web, 'themes', theme))))
    throw new Error(
      `platform.json names the Dex theme ${theme}, which ${web}/themes does not hold.`
    )
  // The site's values for the templates, and the stack's own: where the site is.
  const extra = { ...folder.dex?.extra, site: origin }
  writeFileSync(
    join(state, 'dex.yaml'),
    [
      '# Written by scripts/dev.ts on every start: the Dex of `bun run dev`.',
      `issuer: ${yaml(issuer)}`,
      'storage:',
      '  type: postgres',
      '  config:',
      '    host: /var/run/postgresql',
      '    database: platform',
      '    user: dex',
      '    ssl:',
      '      mode: disable',
      'web:',
      `  http: 0.0.0.0:${dexPort}`,
      `  allowedOrigins: [${yaml(origin)}]`,
      'oauth2:',
      '  skipApprovalScreen: true',
      '  responseTypes: [code]',
      'staticClients:',
      '  - id: platform-console',
      '    name: Platform console',
      '    public: true',
      `    redirectURIs: [${yaml(`${origin}/`)}]`,
      '  - id: platform-psql',
      '    name: psql',
      '    public: true',
      // Dex names its device callback by its path alone (deploy/dex/config.yaml.tmpl).
      "    redirectURIs: ['/device/callback']",
      // The accounts are rows of Dex's `password` table, kept by the sync below.
      'enablePasswordDB: true',
      'frontend:',
      // Without a folder Dex serves the pages built into it, and the theme's files go unread.
      '  dir: /srv/dex/web',
      `  issuer: ${yaml(folder.dex?.name ?? 'dex')}`,
      `  theme: ${yaml(theme)}`,
      `  logoURL: ${yaml(folder.dex?.logo ?? 'theme/logo.png')}`,
      '  extra:',
      ...Object.entries(extra).map(([key, value]) => `    ${yaml(key)}: ${yaml(value)}`),
      '',
    ].join('\n')
  )

  console.log(`Starting Dex at ${issuer} …`)
  must([
    'run',
    '--detach',
    '--rm',
    '--name',
    dex,
    '--network',
    `container:${postgres}`,
    '--volume',
    `${join(state, 'dex.yaml')}:/etc/dex/config.yaml:ro`,
    '--volume',
    `${socket}:/var/run/postgresql`,
    ...[...pages].flatMap(([file, path]) => ['--volume', `${path}:/srv/dex/web/${file}:ro`]),
    dexImage,
    'dex',
    'serve',
    '/etc/dex/config.yaml',
  ])
  await until('Dex', async () => {
    if (!run(['inspect', dex]).ok) throw new Error('Dex exited before it was ready.')
    const answer = await fetch(`http://127.0.0.1:${dexPort}/.well-known/openid-configuration`)
      .then((response) => response.ok)
      .catch(() => false)
    return answer
  })

  // Dex has made its tables: the administrator may manage them on the site's pages.
  psql(
    ['-1', '-v', 'ON_ERROR_STOP=1', '-v', `admin=${admin}`, '-f', '-'],
    [
      `SELECT set_config('deployment.admin', :'admin', false) \\g /dev/null`,
      readFileSync(join(repository, 'deploy/dex/manage.sql'), 'utf8'),
    ].join('\n')
  )

  // Every login role of the platform's is given a Dex account. Removing one, or any other,
  // is the administrator's, on the Accounts page. psql's \watch runs this every two seconds.
  start(
    'The Dex account sync',
    [engine, 'exec', '-i', postgres, 'psql', '-XAtq', '-U', 'postgres', '-d', 'platform'],
    {},
    [
      `\\set hash '${await Bun.password.hash(password, 'bcrypt')}'`,
      `WITH people AS (
         SELECT rolname::text AS email FROM pg_roles
          WHERE rolcanlogin AND NOT rolsuper AND pg_has_role(oid, 'platform_users', 'MEMBER')),
       added AS (
         INSERT INTO dex.password (email, hash, username, user_id)
         SELECT email, convert_to(:'hash', 'UTF8'), split_part(email, '@', 1), md5(email)
           FROM people ON CONFLICT (email) DO NOTHING RETURNING email)
       SELECT 'Dex: ' || email || ' may sign in' FROM added`,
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
  console.log(
    `\nSign in at ${origin}/ as ${admin}, or anyone made on the Roles page, with the ` +
      `password ${yaml(password)}.\n` +
      `PostgreSQL's socket: ${engine} exec -it ${postgres} psql -U postgres platform\n`
  )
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
    }
  )
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  await stop(1)
}

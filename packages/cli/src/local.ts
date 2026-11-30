import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { certificates } from './certs.ts'
import { composeTool } from './engine.ts'
import { report } from './report.ts'
import { addresses, type Answers, flags, ROOT, settle, sh } from './settings.ts'

/**
 * The local stack: PostgreSQL 18 with its token validator, Dex, the relay, an edge in front
 * of them and, when the deployment has a folder of its own, its site — on Docker Compose or
 * Podman Compose, from deploy/compose/compose.yaml. Everything it installs is a SQL file, run
 * by psql beside the server, through PostgreSQL's own socket: no login has a password.
 */
const ACTIONS = ['up', 'init', 'build', 'validate', 'status', 'logs', 'down', 'psql']
const COMPOSE = join(ROOT, 'deploy/compose/compose.yaml')
const step = async (doing: string, code: Promise<number>) => {
  console.log(`· ${doing}`)
  if (await code)
    throw new Error(`${doing} failed. \`deploy local logs\` says what the stack said.`)
}
async function until(what: string, seconds: number, check: () => Promise<boolean>) {
  for (const deadline = Date.now() + seconds * 1000; Date.now() < deadline; await Bun.sleep(1000))
    if (await check().catch(() => false)) return
  throw new Error(
    `${what} did not answer within ${seconds}s. \`deploy local logs\` says what it said.`
  )
}
/** The SQL files a site folder applies, after the platform's own migration. */
export function applied(folder: string | null): string[] {
  if (!folder || !existsSync(join(folder, 'platform.json'))) return []
  const said = JSON.parse(readFileSync(join(folder, 'platform.json'), 'utf8')) as {
    apply?: string[]
  }
  return (said.apply ?? []).map((file) => join(folder, file))
}

export async function local(action: string, args: string[]): Promise<number> {
  if (!ACTIONS.includes(action))
    throw new Error(`Unknown local action: ${action}. One of: ${ACTIONS.join(', ')}.`)
  const { values, rest } = flags(args, ['engine', 'timeout', 'domain'])
  if (rest.length && !['logs', 'down', 'psql'].includes(action))
    throw new Error(`Unexpected argument: ${rest.join(' ')}`)
  const a = settle('local', values.domain ? { PLATFORM_DOMAIN: values.domain } : {})
  const at = addresses('local', a)
  const timeout = Number(values.timeout ?? 120)
  const tool = await composeTool(values.engine)
  // Dex keeps one account with a password, the break-glass administrator: a second, weaker
  // sign-in system, so a deployment on a name of its own must say DEX_LOCAL_ADMIN=1 to have it.
  const asked = process.env.DEX_LOCAL_ADMIN ?? a.DEX_LOCAL_ADMIN
  const passwordDb = asked === '1' || (asked === undefined && a.PLATFORM_DOMAIN === 'localhost')
  // The stack holds TLS for the browser now, and speaks TLS to PostgreSQL: it needs a
  // certificate of its own, and the browser is told to trust the authority that signed it.
  const directory = join(ROOT, 'certs')
  certificates(directory)
  const env: Answers = {
    ...(process.env as Answers),
    ...a,
    PLATFORM_PUBLIC_ORIGIN: new URL(at.site).origin,
    PLATFORM_CERTIFICATES: directory,
    DEX_LOCAL_ADMIN: passwordDb ? '1' : '',
    // Only its hash leaves the settings file.
    DEX_ADMIN_HASH: passwordDb
      ? await Bun.password.hash(a.PLATFORM_ADMIN_PASSWORD!, { algorithm: 'bcrypt', cost: 12 })
      : '',
    PLATFORM_SITE_DIST: at.siteFolder ? join(at.siteFolder, '.dist') : join(ROOT, 'deploy/compose'),
  }
  const run = (more: string[], options: { quiet?: boolean; input?: string } = {}) =>
    sh([...tool, '-p', 'platform', '-f', COMPOSE, ...more], { env, ...options })
  /** psql beside PostgreSQL, through its own socket, as the server's superuser: the one way in without a token. */
  const psql = (more: string[], options: { quiet?: boolean; input?: string } = {}) =>
    run(
      [
        'exec',
        '-T',
        '-e',
        `PGOPTIONS=-c deployment.admin=${a.PLATFORM_ADMIN}`,
        'postgres',
        'psql',
        '-U',
        'postgres',
        '-d',
        'platform',
        '-v',
        'ON_ERROR_STOP=1',
        '--no-psqlrc',
        ...more,
      ],
      options
    )
  const files = (paths: string[]) => paths.map((path) => readFileSync(path, 'utf8')).join('\n')

  if (action === 'validate') return run(['config', '--quiet'])
  if (action === 'status') return run(['ps'])
  if (action === 'logs') return run(['logs', ...rest])
  if (action === 'down') return run(['down', ...rest])
  if (action === 'psql')
    return run(['exec', 'postgres', 'psql', '-U', 'postgres', '-d', 'platform', ...rest])

  await step('Building the images', run(['build', 'postgres', 'relay', 'site']))
  if (action === 'build') return 0
  // The site's own files are built before the stack is started: the build needs no server,
  // and the stack is started once, in one call, so that nothing has to be recreated after.
  if (at.siteFolder) {
    const build = { ...env, PLATFORM_ISSUER: at.issuer, PLATFORM_RELAY_URL: at.relay }
    // The Bun that runs this command builds the site: the one it was started with, wherever
    // it is installed.
    await step(
      'Building the site',
      sh([process.execPath, '--bun', 'x', 'vite', 'build'], { env: build, cwd: at.siteFolder })
    )
  }
  // The whole stack is started at once: PostgreSQL, the issuer, the edge, the relay and the
  // site. One call means one set of containers, and a stack that is already running is
  // recreated by Compose itself rather than by a second call that cannot.
  await step(
    'Starting PostgreSQL, Dex, the edge, the relay and the site',
    run(['up', '-d', 'postgres', 'dex', 'edge', 'relay', ...(at.siteFolder ? ['site'] : [])])
  )
  await until(
    'PostgreSQL',
    timeout,
    async () =>
      (await run(['exec', '-T', 'postgres', 'pg_isready', '-U', 'postgres', '-d', 'platform'], {
        quiet: true,
      })) === 0
  )
  await until(
    'Dex',
    timeout,
    async () =>
      (
        await fetch(`${at.issuer}/.well-known/openid-configuration`, {
          tls: { ca: readFileSync(join(directory, 'ca.crt')) },
        } as RequestInit)
      ).ok
  )
  // A database that is installed is left as it is: its SQL files were written to run once.
  const installed =
    (await psql(['-tAc', "SELECT 1/(to_regclass('platform.installation') IS NOT NULL)::int"], {
      quiet: true,
    })) === 0
  if (installed) console.log('· The platform is installed already: nothing is applied again')
  else {
    const site = applied(at.siteFolder)
    const sql = [
      join(ROOT, 'migrations/0001_platform.sql'),
      ...(site.length ? site : [join(ROOT, 'deploy/sql/administrator.sql')]),
      join(ROOT, 'deploy/sql/harden.sql'),
      join(ROOT, 'deploy/sql/guard.sql'),
    ]
    await step(
      `Installing the platform${site.length ? `, what ${a.PLATFORM_SITE} applies,` : ''} and the guard, in one transaction`,
      psql(['-1', '-f', '-'], { input: files(sql) })
    )
  }
  if (action === 'init') return 0
  await until(
    'The relay',
    timeout,
    async () =>
      (
        await fetch(`${new URL(at.relay).origin}/health`, {
          tls: { ca: readFileSync(join(directory, 'ca.crt')) },
        } as RequestInit)
      ).ok
  )
  await report(at, a, passwordDb)
  return 0
}

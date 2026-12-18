/**
 * Write the Kubernetes ConfigMaps and Secrets a deployment needs: `bun deploy/k8s/render.ts [env]`.
 *
 * `deploy/platform.env` is the one contract both targets read. On Kubernetes it becomes three
 * things: the environment every container is given, the certificates they are mounted, and the
 * SQL the database applies when it makes its cluster. This writes them into
 * `deploy/k8s/generated`, which `deploy/k8s/apply.sh` applies after the manifests themselves.
 *
 * The SQL is read from the working tree, so it is the SQL of the checkout this is run from:
 * render and apply from the same commit as the images.
 */
import { existsSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dir, '../..')
const envFile = process.argv[2] ?? join(root, 'deploy/platform.env')
if (!existsSync(envFile)) {
  console.error(`There is no ${envFile}: copy deploy/platform.env.example and fill it in.`)
  process.exit(1)
}

/**
 * A value as Compose and a shell read it, so that one file means the same thing to both
 * targets: what quotes hold is kept as it is (a `\"` inside double quotes is a quote), and a
 * `#` after a space ends a value that is not quoted. `platform.env.example` says what four of
 * its values are for in such a comment.
 */
const parseValue = (name: string, raw: string): string => {
  const text = raw.trim()
  const quote = text[0]
  if (quote !== '"' && quote !== "'") return text.replace(/ #.*$/, '').trimEnd()
  let parsed = ''
  for (let at = 1; at < text.length; at += 1) {
    const character = text[at]!
    if (quote === '"' && character === '\\' && at + 1 < text.length) {
      at += 1
      parsed += text[at]
    } else if (character === quote) {
      return parsed
    } else {
      parsed += character
    }
  }
  console.error(`${envFile}: the value of ${name} has a quote that is not closed.`)
  process.exit(1)
}

/** The environment, as a shell reads it: `NAME=value`, with `#` comments and blank lines. */
const environment = new Map<string, string>()
for (const line of (await Bun.file(envFile).text()).split('\n')) {
  const at = line.indexOf('=')
  const name = line.slice(0, at).trim()
  if (at < 1 || name.startsWith('#')) continue
  environment.set(name, parseValue(name, line.slice(at + 1)))
}
const value = (name: string): string => {
  const found = environment.get(name)
  if (found === undefined || found === '') {
    console.error(`${envFile} does not set ${name}.`)
    process.exit(1)
  }
  return found
}

/** What a container is given as a secret rather than as configuration. */
const secret = (name: string) => /_(HASH|PASSWORD|SECRET)$/.test(name)
const configuration: Record<string, string> = {}
const secrets: Record<string, string> = {}
for (const [name, value] of environment) (secret(name) ? secrets : configuration)[name] = value

/** The certificates, as the directory `PLATFORM_CERTIFICATES` names. */
const certificates = value('PLATFORM_CERTIFICATES')
const files: Record<string, string> = {
  'edge-tls.crt': 'edge/tls.crt',
  'edge-tls.key': 'edge/tls.key',
  'relay-tls.crt': 'relay/tls.crt',
  'relay-tls.key': 'relay/tls.key',
  'postgres-ca.crt': 'postgres/ca.crt',
  'postgres-server.crt': 'postgres/server.crt',
  'postgres-server.key': 'postgres/server.key',
}
const read = async (path: string): Promise<string> => {
  if (!existsSync(path)) {
    console.error(`There is no ${path}, which ${certificates} is expected to hold.`)
    process.exit(1)
  }
  return Buffer.from(await Bun.file(path).arrayBuffer()).toString('base64')
}
const mounted = Object.fromEntries(
  await Promise.all(
    Object.entries(files).map(async ([key, path]) => [key, await read(join(certificates, path))])
  )
)
const edge = {
  'tls.crt': mounted['edge-tls.crt'],
  'tls.key': mounted['edge-tls.key'],
}

/** The SQL the database applies when it makes its cluster, and the script that applies it. */
const sql = async (path: string): Promise<string> => {
  const file = join(root, path)
  if (!existsSync(file)) {
    console.error(`There is no ${file}.`)
    process.exit(1)
  }
  return await Bun.file(file).text()
}
const install = await sql('deploy/compose/install.sh')
const platformSql = { 'platform.sql': await sql('packages/core/install/platform.sql') }
const deploySql = {
  'pg_cron.sql': await sql('deploy/images/postgres/sql/pg_cron.sql'),
  'harden.sql': await sql('deploy/images/postgres/sql/harden.sql'),
  'guard.sql': await sql('deploy/images/postgres/sql/guard.sql'),
  'administrator.sql': await sql('deploy/images/postgres/sql/administrator.sql'),
}

const generated = join(root, 'deploy/k8s/generated')
const labels = { app: 'platform' }
const write = async (name: string, documents: unknown[]) => {
  const body = documents.map((document) => JSON.stringify(document, null, 2)).join('\n---\n')
  await Bun.write(join(generated, name), `${body}\n`)
  console.log(`Wrote deploy/k8s/generated/${name}`)
}

await write('env.yaml', [
  {
    apiVersion: 'v1',
    kind: 'ConfigMap',
    metadata: { name: 'platform-env', labels },
    data: configuration,
  },
])
await write('secrets.yaml', [
  {
    apiVersion: 'v1',
    kind: 'Secret',
    metadata: { name: 'platform-secrets', labels },
    type: 'Opaque',
    stringData: secrets,
  },
  {
    apiVersion: 'v1',
    kind: 'Secret',
    metadata: { name: 'platform-certs', labels },
    type: 'Opaque',
    data: mounted,
  },
  // What the gateway ends TLS with for the issuer and the site.
  {
    apiVersion: 'v1',
    kind: 'Secret',
    metadata: { name: 'platform-edge-tls', labels },
    type: 'kubernetes.io/tls',
    data: edge,
  },
])
await write('sql.yaml', [
  {
    apiVersion: 'v1',
    kind: 'ConfigMap',
    metadata: { name: 'platform-install', labels },
    data: { 'install.sh': install },
  },
  {
    apiVersion: 'v1',
    kind: 'ConfigMap',
    metadata: { name: 'platform-sql', labels },
    data: platformSql,
  },
  {
    apiVersion: 'v1',
    kind: 'ConfigMap',
    metadata: { name: 'platform-deploy-sql', labels },
    data: deploySql,
  },
])

if (!secrets.AUTH_ADMIN_HASH) {
  console.log(
    'AUTH_ADMIN_HASH is empty: the break-glass account has no password, and nobody can sign in until one is set.'
  )
}
console.log(
  `${Object.keys(configuration).length} settings, ${Object.keys(secrets).length} secrets, ` +
    `${Object.keys(mounted).length} certificate files`
)

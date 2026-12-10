/**
 * The configuration, read from YAML or JSON, or from a TypeScript or JavaScript module whose
 * default export is the object (or a function that returns it). Its keys are named as Dex
 * named the same things. A top-level key the issuer does not know is reported and ignored; a
 * value or a connector setting it cannot honour stops it, so a feature that is not here, such
 * as a restriction on who may sign in, is never silently assumed.
 */
import { resolve } from 'node:path'
import { settings } from './connector.ts'
import type { Client, Config, ConnectorConfig, StaticPassword, StorageConfig } from './types.ts'
import {
  duration,
  expandEnv,
  list,
  object,
  oneOf,
  optional,
  origins,
  string,
  strings,
} from './values.ts'

/** The top-level keys the issuer knows. */
const known = new Set(
  'issuer storage web frontend oauth2 expiry staticClients connectors enablePasswordDB staticPasswords'.split(
    ' '
  )
)

export async function loadConfig(file: string): Promise<Config> {
  const path = resolve(file)
  let raw: unknown
  if (/\.[cm]?[jt]sx?$/.test(path)) {
    const value = (await import(path)).default
    raw = typeof value === 'function' ? await value() : value
  } else {
    raw = Bun.YAML.parse(await Bun.file(path).text())
  }
  return parseConfig(raw)
}

export function parseConfig(raw: unknown, warn = (m: string) => console.warn(m)): Config {
  const root = object(raw, 'the configuration')
  for (const key of Object.keys(root))
    if (!known.has(key)) warn(`auth ignores the configuration's ${key}: it is not supported.`)

  const issuer = string(root.issuer, 'issuer').replace(/\/+$/, '')
  const url = new URL(issuer)
  if (!/^https?:$/.test(url.protocol) || url.search || url.hash)
    throw new Error(`issuer: ${issuer} must be an http(s) URL with no query or fragment.`)

  const web = object(root.web ?? {}, 'web')
  const http = string(web.http ?? '0.0.0.0:5556', 'web.http')
  const colon = http.lastIndexOf(':')
  const port = Number(http.slice(colon + 1))
  if (colon < 0 || !Number.isInteger(port)) throw new Error(`web.http: ${http} is not host:port.`)
  if (web.https)
    throw new Error('web.https is not supported: terminate TLS in front of the issuer.')

  const frontend = object(root.frontend ?? {}, 'frontend')
  for (const key of Object.keys(frontend))
    if (!['site', 'path', 'extra'].includes(key))
      warn(`auth ignores frontend.${key}: the pages are the client's own (frontend.site).`)
  const extra = object(frontend.extra ?? {}, 'frontend.extra')
  const site = string(frontend.site, 'frontend.site').replace(/\/+$/, '')
  if (!/^https?:$/.test(new URL(site).protocol))
    throw new Error('frontend.site: it must be an http(s) URL, where the pages are.')

  const oauth2 = object(root.oauth2 ?? {}, 'oauth2')
  const responseTypes = strings(oauth2.responseTypes ?? ['code'], 'oauth2.responseTypes')
  if (responseTypes.some((type) => type !== 'code'))
    throw new Error('oauth2.responseTypes: the issuer issues authorization codes alone ([code]).')

  const expiry = object(root.expiry ?? {}, 'expiry')
  const enablePasswordDB = root.enablePasswordDB === true
  const staticPasswords = list(root.staticPasswords, 'staticPasswords').map(staticPassword)
  if (staticPasswords.length && !enablePasswordDB)
    warn('staticPasswords are unused: enablePasswordDB is not true.')

  return {
    issuer,
    basePath: url.pathname.replace(/\/+$/, ''),
    storage: storage(object(expandEnv(root.storage ?? { type: 'memory' }), 'storage')),
    http: { hostname: http.slice(0, colon).replace(/^\[|\]$/g, '') || '0.0.0.0', port },
    allowedOrigins: origins(web.allowedOrigins ?? [], 'web.allowedOrigins'),
    trustedProxies: strings(web.trustedProxies ?? [], 'web.trustedProxies'),
    frontend: {
      site,
      path: optional(frontend.path) ?? '/sign-in/',
      extra: {
        site,
        ...Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, `${v ?? ''}`])),
      },
    },
    expiry: {
      // A token is a login: the shorter it lives, the less of a stolen one there is to use.
      // It is renewed with a refresh token while the reader works, so it need not be long.
      idTokens: duration(expiry.idTokens ?? '1h', 'expiry.idTokens'),
      // A sign-in in flight: long enough for a person to finish one at their provider, and
      // no longer — anyone may start one, and each one is remembered until it ends.
      authRequests: duration(expiry.authRequests ?? '10m', 'expiry.authRequests'),
      deviceRequests: duration(expiry.deviceRequests ?? '5m', 'expiry.deviceRequests'),
      refreshTokens: duration(expiry.refreshTokens ?? '168h', 'expiry.refreshTokens'),
    },
    staticClients: list(root.staticClients, 'staticClients').map(staticClient),
    connectors: list(root.connectors, 'connectors').map((item, i) => connector(item, i, issuer)),
    enablePasswordDB,
    staticPasswords,
  }
}

/** Where the tables live: in memory, in a SQLite file or in PostgreSQL. */
export function storage(s: Record<string, unknown>): StorageConfig {
  const type = string(s.type, 'storage.type')
  const c = object(s.config ?? {}, 'storage.config')
  if (type === 'memory') return { type }
  if (type === 'sqlite3') return { type, file: string(c.file, 'storage.config.file') }
  if (type === 'postgres') {
    const ssl = object(c.ssl ?? {}, 'storage.config.ssl')
    const sslMode = oneOf(optional(ssl.mode) ?? 'verify-full', 'storage.config.ssl.mode', [
      'disable',
      'require',
      'verify-ca',
      'verify-full',
    ])
    return {
      type,
      host: optional(c.host) ?? 'localhost',
      port: Number(c.port ?? 5432),
      database: optional(c.database) ?? 'postgres',
      user: optional(c.user) ?? 'postgres',
      password: optional(c.password) ?? '',
      sslMode,
      caFile: optional(ssl.caFile),
    }
  }
  throw new Error(`storage.type: ${type} is not supported: use sqlite3, postgres or memory.`)
}

/** An application that may sign in: it is known here, with the ways it may sign in. */
export function staticClient(item: unknown, i: number): Client {
  const c = object(item, `staticClients[${i}]`)
  const id = string(c.id, `staticClients[${i}].id`)
  const isPublic = c.public === true
  const secret = optional(c.secret) ?? ''
  if (!isPublic && !secret) throw new Error(`client ${id}: give it a secret, or public: true.`)
  return {
    id,
    secret: isPublic ? '' : secret,
    name: optional(c.name) ?? id,
    public: isPublic,
    redirectURIs: strings(c.redirectURIs ?? [], `client ${id}'s redirectURIs`),
    allowedConnectors: strings(c.allowedConnectors ?? [], `client ${id}'s allowedConnectors`),
  }
}

/** An account with a password, held in the configuration rather than in the database. */
export function staticPassword(item: unknown, i: number): StaticPassword {
  const p = object(item, `staticPasswords[${i}]`)
  const email = string(p.email, `staticPasswords[${i}].email`).toLowerCase()
  const fromEnv = optional(p.hashFromEnv)
  const hash = fromEnv ? (process.env[fromEnv] ?? '') : (optional(p.hash) ?? '')
  if (!/^\$2[aby]?\$/.test(hash))
    throw new Error(
      `password ${email}: ${fromEnv ? `the environment's ${fromEnv}` : 'hash'} is not a bcrypt hash.`
    )
  return {
    email,
    hash,
    username: optional(p.username) ?? email.split('@')[0]!,
    userID: optional(p.userID) ?? email,
    name: optional(p.name) ?? '',
  }
}

/** The connectors: each one's settings are checked as it is read. */
export function connector(item: unknown, i: number, issuer: string): ConnectorConfig {
  const c = object(item, `connectors[${i}]`)
  const id = string(c.id, `connectors[${i}].id`)
  const type = string(c.type, `connectors[${i}].type`)
  if (type !== 'oidc') throw new Error(`connector ${id}: type ${type} is not supported, only oidc.`)
  if (id === 'local') throw new Error('connector local: the name is the password database.')
  const connector: ConnectorConfig = {
    id,
    type,
    name: optional(c.name) ?? id,
    config: expandEnv(object(c.config ?? {}, `connector ${id}'s config`)) as Record<
      string,
      unknown
    >,
  }
  // Its settings are checked now, so one the issuer cannot honour stops it at start.
  settings(connector, issuer)
  return connector
}

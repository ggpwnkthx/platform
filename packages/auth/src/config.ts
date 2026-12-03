/**
 * The configuration, read from YAML or JSON, or from a TypeScript or JavaScript module whose
 * default export is the object (or a function that returns it). Its keys are named as Dex
 * named the same things. A top-level key the issuer does not know is reported and ignored; a
 * value or a connector setting it cannot honour stops it, so a feature that is not here, such
 * as a restriction on who may sign in, is never silently assumed.
 */
import { resolve } from 'node:path'
import { settings } from './oidc.ts'

export interface Client {
  id: string
  secret: string
  name: string
  public: boolean
  redirectURIs: string[]
  allowedConnectors: string[]
}
export interface ConnectorConfig {
  id: string
  type: string
  name: string
  config: Record<string, unknown>
}
export interface StaticPassword {
  email: string
  hash: string
  username: string
  userID: string
  name: string
}
export type StorageConfig =
  | { type: 'memory' }
  | { type: 'sqlite3'; file: string }
  | {
      type: 'postgres'
      host: string
      port: number
      database: string
      user: string
      password: string
      sslMode: 'disable' | 'require' | 'verify-ca' | 'verify-full'
      caFile?: string
    }

export interface Config {
  /** The issuer exactly as tokens carry it, with no trailing slash. */
  issuer: string
  /** The issuer's path, under which every endpoint is served: '' for none. */
  basePath: string
  storage: StorageConfig
  http: { hostname: string; port: number }
  allowedOrigins: string[]
  /** Peers whose X-Forwarded-For is believed: the proxies in front of the issuer. */
  trustedProxies: string[]
  frontend: {
    /** The built sign-in pages: an index.html and its files (src/pages.ts). */
    dir?: string
    /** The name the plain pages go by, when there is no `dir`. */
    issuer: string
    /** Values the pages are given as they are. */
    extra: Record<string, string>
  }
  /** Lifetimes in seconds. */
  expiry: {
    idTokens: number
    authRequests: number
    deviceRequests: number
    /** How long a refresh token is a login: it may renew the token it was given with. */
    refreshTokens: number
  }
  staticClients: Client[]
  connectors: ConnectorConfig[]
  enablePasswordDB: boolean
  staticPasswords: StaticPassword[]
}

type Obj = Record<string, unknown>
const known = new Set([
  'issuer',
  'storage',
  'web',
  'frontend',
  'oauth2',
  'expiry',
  'staticClients',
  'connectors',
  'enablePasswordDB',
  'staticPasswords',
])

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
    if (!['dir', 'issuer', 'extra'].includes(key))
      warn(`auth ignores frontend.${key}: the pages' look is their build's (frontend.dir).`)
  const extra = object(frontend.extra ?? {}, 'frontend.extra')

  const oauth2 = object(root.oauth2 ?? {}, 'oauth2')
  const responseTypes = strings(oauth2.responseTypes ?? ['code'], 'oauth2.responseTypes')
  if (responseTypes.some((type) => type !== 'code'))
    throw new Error('oauth2.responseTypes: the issuer issues authorization codes alone ([code]).')

  const expiry = object(root.expiry ?? {}, 'expiry')
  const enablePasswordDB = root.enablePasswordDB === true
  const staticPasswords = list(root.staticPasswords, 'staticPasswords').map(staticPassword)
  if (staticPasswords.length && !enablePasswordDB)
    warn('staticPasswords are unused: enablePasswordDB is not true.')

  const connectors = list(root.connectors, 'connectors').map((item, i) => {
    const c = object(item, `connectors[${i}]`)
    const id = string(c.id, `connectors[${i}].id`)
    const type = string(c.type, `connectors[${i}].type`)
    if (type !== 'oidc')
      throw new Error(`connector ${id}: type ${type} is not supported, only oidc.`)
    if (id === 'local') throw new Error('connector local: the name is the password database.')
    const config = expandEnv(object(c.config ?? {}, `connector ${id}'s config`)) as Obj
    const connector = { id, type, name: optional(c.name) ?? id, config }
    // Its settings are checked now, so one the issuer cannot honour stops it at start.
    settings(connector, issuer)
    return connector
  })

  return {
    issuer,
    basePath: url.pathname.replace(/\/+$/, ''),
    storage: storage(object(expandEnv(root.storage ?? { type: 'memory' }), 'storage')),
    http: { hostname: http.slice(0, colon).replace(/^\[|\]$/g, '') || '0.0.0.0', port },
    allowedOrigins: strings(web.allowedOrigins ?? [], 'web.allowedOrigins'),
    trustedProxies: strings(web.trustedProxies ?? [], 'web.trustedProxies'),
    frontend: {
      dir: optional(frontend.dir),
      issuer: optional(frontend.issuer) ?? 'Platform',
      extra: Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, `${v ?? ''}`])),
    },
    expiry: {
      idTokens: duration(expiry.idTokens ?? '24h', 'expiry.idTokens'),
      authRequests: duration(expiry.authRequests ?? '24h', 'expiry.authRequests'),
      deviceRequests: duration(expiry.deviceRequests ?? '5m', 'expiry.deviceRequests'),
      refreshTokens: duration(expiry.refreshTokens ?? '168h', 'expiry.refreshTokens'),
    },
    staticClients: list(root.staticClients, 'staticClients').map(staticClient),
    connectors,
    enablePasswordDB,
    staticPasswords,
  }
}

function storage(s: Obj): StorageConfig {
  const type = string(s.type, 'storage.type')
  const c = object(s.config ?? {}, 'storage.config')
  if (type === 'memory') return { type }
  if (type === 'sqlite3') return { type, file: string(c.file, 'storage.config.file') }
  if (type === 'postgres') {
    const ssl = object(c.ssl ?? {}, 'storage.config.ssl')
    const sslMode = (optional(ssl.mode) ?? 'verify-full') as 'disable'
    if (!['disable', 'require', 'verify-ca', 'verify-full'].includes(sslMode))
      throw new Error(`storage.config.ssl.mode: ${sslMode} is not supported.`)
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

function staticClient(item: unknown, i: number): Client {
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

function staticPassword(item: unknown, i: number): StaticPassword {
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

/** A Go duration, such as 1h, 5m or 1h30m, in seconds. */
export function duration(value: unknown, name: string): number {
  const text = `${value}`
  const units: Record<string, number> = { h: 3600, m: 60, s: 1, ms: 0.001 }
  let rest = text
  let total = 0
  while (rest) {
    const match = /^(\d+(?:\.\d+)?)(ms|h|m|s)/.exec(rest)
    if (!match) throw new Error(`${name}: ${text} is not a duration such as 1h or 5m.`)
    total += Number(match[1]) * units[match[2]!]!
    rest = rest.slice(match[0].length)
  }
  if (!(total > 0)) throw new Error(`${name}: ${text} is not a duration such as 1h or 5m.`)
  return total
}

/** $NAME and ${NAME} in every string, in the storage and connector settings. */
export function expandEnv(value: unknown): unknown {
  if (typeof value === 'string')
    return value.replace(
      /\$(?:\{(\w+)\}|(\w+))/g,
      (_, a: string, b: string) => process.env[a ?? b] ?? ''
    )
  if (Array.isArray(value)) return value.map(expandEnv)
  if (value && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, expandEnv(v)]))
  return value
}

function object(value: unknown, name: string): Obj {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error(`${name} must be a mapping.`)
  return value as Obj
}
function list(value: unknown, name: string): unknown[] {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value)) throw new Error(`${name} must be a list.`)
  return value
}
function strings(value: unknown, name: string): string[] {
  const items = list(value, name)
  if (items.some((item) => typeof item !== 'string')) throw new Error(`${name} must list strings.`)
  return items as string[]
}
function string(value: unknown, name: string): string {
  if (typeof value !== 'string' || !value) throw new Error(`${name} is required.`)
  return value
}
function optional(value: unknown): string | undefined {
  return value === undefined || value === null || value === '' ? undefined : `${value}`
}

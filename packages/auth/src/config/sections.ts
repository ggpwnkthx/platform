/**
 * The sections of the configuration that have their own rules: the storage, the clients
 * and the password accounts. Each is read on its own and says what is wrong with it.
 */
import { settings } from '../oidc/settings.ts'
import type { Client, ConnectorConfig, StaticPassword, StorageConfig } from './types.ts'
import { expandEnv, object, optional, string, strings } from './values.ts'

/** Where the tables live: in memory, in a SQLite file or in PostgreSQL. */
export function storage(s: Record<string, unknown>): StorageConfig {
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

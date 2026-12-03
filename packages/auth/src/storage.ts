/**
 * What outlives a restart: the signing keys, and the clients, connectors and password accounts
 * that are managed in the database beside the configuration's own. The issuer writes the keys alone;
 * the other three are read on every sign-in, so a row written by an administrator (in the
 * platform, through the `identity` views) is seen at once.
 *
 * One SQL client for both backends (Bun.SQL): SQLite for a single container, PostgreSQL where
 * the tables should be managed with SQL. In PostgreSQL the lists are text[] and the connector
 * settings jsonb; in SQLite both are JSON text.
 */
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { SQL } from 'bun'
import type { Client, ConnectorConfig, StorageConfig } from './config.ts'
import type { Identity } from './server.ts'

export interface Account {
  email: string
  hash: string
  username: string
  userID: string
  name: string
  emailVerified: boolean
}

/**
 * A refresh token: what the issuer keeps of the token it gave a person, so that the token
 * may be renewed without asking the person's connector again.
 *
 * The token itself is never kept: only its hash, which is the key it is found by. A copy of
 * the table is therefore no use to anyone: the token it holds cannot be read back.
 */
export interface RefreshToken {
  /** The hash of the token. */
  id: string
  /** The client the token was given to. */
  clientId: string
  /**
   * The chain the token belongs to: the hash of the token it was made from. Every token a
   * renewal gives is of the same chain, and a copied token ends its chain alone.
   */
  family: string
  identity: Identity
  /** The scopes the token was given for. */
  scopes: string[]
  /** When it was made, and when it ends, in milliseconds. */
  created: number
  expires: number
  /** When it was used, in milliseconds: a token is good once. */
  used: number
}

const postgresTables = [
  `CREATE TABLE IF NOT EXISTS signing_keys (
     id text PRIMARY KEY, jwk text NOT NULL, created bigint NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS clients (
     id text PRIMARY KEY, secret text NOT NULL DEFAULT '', name text NOT NULL DEFAULT '',
     public boolean NOT NULL DEFAULT false, redirect_uris text[] NOT NULL DEFAULT '{}',
     allowed_connectors text[] NOT NULL DEFAULT '{}')`,
  `CREATE TABLE IF NOT EXISTS connectors (
     id text PRIMARY KEY, type text NOT NULL, name text NOT NULL DEFAULT '',
     config jsonb NOT NULL DEFAULT '{}')`,
  `CREATE TABLE IF NOT EXISTS passwords (
     email text PRIMARY KEY, hash text NOT NULL, username text NOT NULL DEFAULT '',
     user_id text NOT NULL, name text NOT NULL DEFAULT '', email_verified boolean)`,
  `CREATE TABLE IF NOT EXISTS refresh_tokens (
     id text PRIMARY KEY, client_id text NOT NULL, family text NOT NULL DEFAULT '',
     connector_id text NOT NULL, user_id text NOT NULL,
     username text NOT NULL DEFAULT '', preferred_username text NOT NULL DEFAULT '',
     name text NOT NULL DEFAULT '', email text NOT NULL, email_verified boolean NOT NULL DEFAULT false,
     auth_time bigint NOT NULL DEFAULT 0, scopes text NOT NULL DEFAULT '',
     created bigint NOT NULL, expires bigint NOT NULL, used bigint NOT NULL DEFAULT 0)`,
]
const sqliteTables = postgresTables.map((ddl) =>
  ddl
    .replace(/text\[\] NOT NULL DEFAULT '\{\}'/g, "text NOT NULL DEFAULT '[]'")
    .replace(/jsonb/g, 'text')
    .replace(/boolean NOT NULL DEFAULT false/g, 'integer NOT NULL DEFAULT 0')
    .replace(/boolean/g, 'integer')
)

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value : JSON.parse(`${value || '[]'}`)
const flag = (value: unknown) => value === true || value === 1 || value === '1' || value === 't'

export class Storage {
  private constructor(
    readonly sql: SQL,
    private readonly postgres: boolean
  ) {}

  static async open(config: StorageConfig): Promise<Storage> {
    let storage: Storage
    if (config.type === 'postgres') {
      const socket = config.host.startsWith('/')
      const tls =
        config.sslMode === 'disable' || socket
          ? false
          : config.caFile
            ? { ca: await Bun.file(config.caFile).text() }
            : config.sslMode
      const sql = new SQL({
        adapter: 'postgres',
        ...(socket ? { path: config.host } : { hostname: config.host }),
        port: config.port,
        database: config.database,
        username: config.user,
        password: config.password || undefined,
        tls,
        max: 4,
      })
      storage = new Storage(sql, true)
    } else {
      const file = config.type === 'sqlite3' ? config.file : ':memory:'
      if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
      const sql = new SQL({ adapter: 'sqlite', filename: file })
      if (file !== ':memory:') await sql.unsafe('PRAGMA journal_mode = WAL')
      await sql.unsafe('PRAGMA busy_timeout = 5000')
      storage = new Storage(sql, false)
    }
    for (const ddl of storage.postgres ? postgresTables : sqliteTables)
      await storage.sql.unsafe(ddl)
    return storage
  }

  async keys(): Promise<{ id: string; jwk: JsonWebKey }[]> {
    const rows = await this.sql`SELECT id, jwk FROM signing_keys ORDER BY created DESC, id`
    return rows.map((row: { id: string; jwk: string }) => ({
      id: row.id,
      jwk: JSON.parse(row.jwk),
    }))
  }

  async addKey(id: string, jwk: JsonWebKey) {
    const created = Math.floor(Date.now() / 1000)
    await this.sql`INSERT INTO signing_keys (id, jwk, created)
                   VALUES (${id}, ${JSON.stringify(jwk)}, ${created}) ON CONFLICT (id) DO NOTHING`
  }

  async client(id: string): Promise<Client | undefined> {
    const [row] = await this.sql`SELECT * FROM clients WHERE id = ${id}`
    return (
      row && {
        id: row.id,
        secret: row.secret ?? '',
        name: row.name || row.id,
        public: flag(row.public),
        redirectURIs: strings(row.redirect_uris),
        allowedConnectors: strings(row.allowed_connectors),
      }
    )
  }

  async connectors(): Promise<ConnectorConfig[]> {
    const rows = await this.sql`SELECT id, type, name, config FROM connectors ORDER BY id`
    return rows.map((row: Record<string, unknown>) => ({
      id: `${row.id}`,
      type: `${row.type}`,
      name: `${row.name || row.id}`,
      config: typeof row.config === 'string' ? JSON.parse(row.config) : (row.config ?? {}),
    }))
  }

  async account(email: string): Promise<Account | undefined> {
    const [row] = await this.sql`SELECT * FROM passwords WHERE email = ${email.toLowerCase()}`
    return (
      row && {
        email: row.email,
        hash: row.hash,
        username: row.username || row.email.split('@')[0],
        userID: row.user_id,
        name: row.name ?? '',
        // Unset is verified: the account was made by someone who could make it.
        emailVerified: row.email_verified === null ? true : flag(row.email_verified),
      }
    )
  }

  async ping() {
    await this.sql`SELECT 1`
  }

  /** The refresh token of that hash, when it is there. */
  async refreshToken(id: string): Promise<RefreshToken | undefined> {
    const [row] = await this.sql`SELECT * FROM refresh_tokens WHERE id = ${id}`
    if (!row) return undefined
    return {
      id: `${row.id}`,
      clientId: `${row.client_id}`,
      family: `${row.family || row.id}`,
      identity: {
        connectorId: `${row.connector_id}`,
        userId: `${row.user_id}`,
        username: row.username || '',
        preferredUsername: row.preferred_username || '',
        name: row.name || '',
        email: `${row.email}`,
        emailVerified: flag(row.email_verified),
        authTime: Number(row.auth_time ?? 0),
      },
      scopes: `${row.scopes ?? ''}`.split(' ').filter(Boolean),
      created: Number(row.created ?? 0),
      expires: Number(row.expires ?? 0),
      used: Number(row.used ?? 0),
    }
  }

  /** Keeps a refresh token: the token itself is not kept, only its hash. */
  async addRefreshToken(token: RefreshToken) {
    const { identity } = token
    await this.sql`INSERT INTO refresh_tokens
      (id, client_id, family, connector_id, user_id, username, preferred_username, name, email,
       email_verified, auth_time, scopes, created, expires, used)
      VALUES (${token.id}, ${token.clientId}, ${token.family},
              ${identity.connectorId}, ${identity.userId},
              ${identity.username}, ${identity.preferredUsername}, ${identity.name}, ${identity.email},
              ${identity.emailVerified}, ${identity.authTime}, ${token.scopes.join(' ')},
              ${token.created}, ${token.expires}, ${token.used})`
  }

  /** The token has been used: it is good once, and this says it was. */
  async useRefreshToken(id: string) {
    await this.sql`UPDATE refresh_tokens SET used = ${Date.now()} WHERE id = ${id}`
  }

  /** Every token of the chain ends: a token was copied. */
  async revokeRefreshTokens(family: string) {
    await this.sql`DELETE FROM refresh_tokens WHERE family = ${family}`
  }

  /** The tokens that have ended are swept away, and the used ones a little later. */
  async sweepRefreshTokens(now: number) {
    await this.sql`DELETE FROM refresh_tokens
      WHERE expires < ${now} OR (used > 0 AND used < ${now - 600_000})`
  }

  close() {
    return this.sql.close()
  }
}

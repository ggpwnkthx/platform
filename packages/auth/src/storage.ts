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

export interface Account {
  email: string
  hash: string
  username: string
  userID: string
  name: string
  emailVerified: boolean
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

  close() {
    return this.sql.close()
  }
}

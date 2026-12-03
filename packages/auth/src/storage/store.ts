/**
 * What outlives a restart: the signing keys, and the clients, connectors and password accounts
 * that are managed in the database beside the configuration's own. The issuer writes the keys
 * alone; the other three are read on every sign-in, so a row written by an administrator (in
 * the platform, through the `identity` views) is seen at once.
 *
 * One SQL client for both backends (Bun.SQL): SQLite for a single container, PostgreSQL where
 * the tables should be managed with SQL.
 */
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { SQL } from 'bun'
import type { Client, ConnectorConfig, StorageConfig } from '../config/types.ts'
import { RefreshTokens } from './refresh.ts'
import { postgresTables, sqliteTables } from './tables.ts'
import type { Account } from './types.ts'

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value : JSON.parse(`${value || '[]'}`)
const flag = (value: unknown) => value === true || value === 1 || value === '1' || value === 't'

export class Storage {
  /** The refresh tokens, which are kept apart: they have a life of their own. */
  readonly refresh: RefreshTokens

  private constructor(
    readonly sql: SQL,
    private readonly postgres: boolean
  ) {
    this.refresh = new RefreshTokens(sql)
  }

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

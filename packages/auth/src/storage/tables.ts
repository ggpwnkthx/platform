/**
 * The tables the issuer keeps, in PostgreSQL and in SQLite. They are the same tables: in
 * PostgreSQL the lists are text[] and the connector settings jsonb; in SQLite both are JSON
 * text, and the booleans are integers. A row of either is read with `flag` and `strings`.
 */
export const postgresTables = [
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

export const sqliteTables = postgresTables.map((ddl) =>
  ddl
    .replace(/text\[\] NOT NULL DEFAULT '\{\}'/g, "text NOT NULL DEFAULT '[]'")
    .replace(/jsonb/g, 'text')
    .replace(/boolean NOT NULL DEFAULT false/g, 'integer NOT NULL DEFAULT 0')
    .replace(/boolean/g, 'integer')
)

/** A boolean, as PostgreSQL and SQLite write it. */
export const flag = (value: unknown) =>
  value === true || value === 1 || value === '1' || value === 't'

/** A list of strings, as JSON text or as a list. */
export const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value : JSON.parse(`${value || '[]'}`)

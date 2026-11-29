import type { Db } from '../db.ts'

/** A session on the database, as PostgreSQL shows it to the caller. */
export interface SessionInfo {
  pid: number
  role: string
  application: string
  state: string | null
  since: string
  waiting_on: string | null
  query: string | null
  blocked_by: number[]
  this_one: boolean
}

/** How large a table is, how many rows it holds, and when it was last kept. */
export interface TableStatsInfo {
  schema: string
  name: string
  kind: string
  live_rows: number
  dead_rows: number
  size: string
  vacuumed: string | null
  analyzed: string | null
  can_maintain: boolean
}

/** An extension: the one installed, and the one the server could install. */
export interface ExtensionInfo {
  name: string
  available: string
  installed: string | null
  comment: string | null
  schema: string | null
  trusted: boolean
}

/**
 * The database as a whole, as the caller may see it: the sessions on it, the tables by
 * size, and the extensions that are installed or could be.
 */
export const sessions = async (db: Db) =>
  (await db.query<SessionInfo>('SELECT * FROM platform.catalog_sessions ORDER BY since')).rows

export const tableStats = async (db: Db) =>
  (
    await db.query<TableStatsInfo>(
      'SELECT * FROM platform.catalog_table_stats ORDER BY bytes DESC, 1, 2'
    )
  ).rows

export const extensions = async (db: Db) =>
  (await db.query<ExtensionInfo>('SELECT * FROM platform.catalog_extensions ORDER BY 1')).rows

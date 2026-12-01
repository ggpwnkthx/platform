import type { Db } from './db.ts'

export interface RoleInfo {
  name: string
  login: boolean
  inherit: boolean
  create_role: boolean
  bypass_rls: boolean
  superuser: boolean
  /** How many sessions it may hold at once; -1 where there is no limit. */
  connection_limit: number
  admits: boolean
}
export interface MembershipInfo {
  role: string
  member: string
  admin_option: boolean
  inherit_option: boolean
  set_option: boolean
}
export interface PolicyInfo {
  schema: string
  table: string
  name: string
  permissive: string
  roles: string[]
  command: string
  using: string | null
  check: string | null
  applies: boolean
}
export interface GrantInfo {
  schema: string
  table: string | null
  column: string | null
  grantee: string
  privilege: string
  grantor: string
  grantable: boolean
}
export type Hold = 'all' | 'some' | 'none'
export interface ReachInfo {
  role: string
  table: string
  usage: boolean
  select: Hold
  insert: Hold
  update: Hold
  references: Hold
  delete: boolean
  truncate: boolean
  trigger: boolean
}
/** The roles and memberships the caller may see: the platform's functions answer for them. */
export async function roles(db: Db) {
  const found = await db.query<RoleInfo>(`
    SELECT r.*, pg_has_role(r.name::name, 'MEMBER WITH ADMIN OPTION') AS admits
      FROM platform.visible_roles() r`)
  const memberships = await db.query<MembershipInfo>('SELECT * FROM platform.visible_memberships()')
  return { roles: found.rows, memberships: memberships.rows }
}

/** Row policies, and whether each applies to the caller by name, through a group or as PUBLIC. */
export async function policies(db: Db, schema: string, table?: string): Promise<PolicyInfo[]> {
  const result = await db.query<PolicyInfo>(
    `SELECT * FROM platform.access_policies
      WHERE schema = $1 AND ($2::text IS NULL OR "table" = $2) ORDER BY 2, 3`,
    [schema, table ?? null]
  )
  return result.rows
}

/** Every grant in a schema, from the ACLs themselves: the schema, its tables, their columns. */
export async function grants(db: Db, schema: string, table?: string | null): Promise<GrantInfo[]> {
  const result = await db.query<GrantInfo>(
    `SELECT * FROM platform.access_grants WHERE schema = $1
      ${table === undefined ? '' : 'AND "table" IS NOT DISTINCT FROM $2::text'}
      ORDER BY "table" NULLS FIRST, "column" NULLS FIRST, grantee, privilege`,
    table === undefined ? [schema] : [schema, table]
  )
  return result.rows
}

/**
 * What each role may do in a schema: PostgreSQL's own answer for that role, so a right
 * held through a group or through PUBLIC counts.
 */
export async function reach(
  db: Db,
  schema: string,
  only: { role?: string; table?: string } = {}
): Promise<ReachInfo[]> {
  const result = await db.query<ReachInfo>('SELECT * FROM platform.reach($1, $2, $3)', [
    schema,
    only.role ?? null,
    only.table ?? null,
  ])
  return result.rows
}
/**
 * A version of a row. The kept ones are those a write ended, with when, by whom and how; the
 * current one is the row itself, which no write has ended (`until` is null).
 */
export interface VersionInfo {
  schema: string
  table: string
  id: string
  version: number
  since: string
  until: string | null
  ended_by: string | null
  ended_how: 'UPDATE' | 'DELETE' | null
  /** The row as it was, cut to the columns the reader may read. */
  data: Record<string, unknown>
  /** The version that came after, where it is kept too: what the write changed it into. */
  next: Record<string, unknown> | null
}
const versionColumns = `schema_name AS schema, table_name AS table, id::text AS id,
  version::int AS version, since::text AS since, until::text AS until, ended_by, ended_how, data`

/** The kept versions of one row that the reader may read, newest first. */
export async function rowVersions(
  db: Db,
  schema: string,
  table: string,
  id: string
): Promise<VersionInfo[]> {
  const result = await db.query<VersionInfo>(
    `SELECT ${versionColumns}, lag(data) OVER (ORDER BY since DESC) AS next
       FROM platform.row_versions
      WHERE relation = to_regclass(format('%I.%I', $1::text, $2::text)) AND id = $3::uuid
      ORDER BY since DESC`,
    [schema, table, id]
  )
  return result.rows
}

/**
 * The versions writes ended in a schema, newest first: what each was, and what it became where
 * that is kept. A row's newest kept version became the row as it is now, which is its table's.
 */
export async function recentVersions(
  db: Db,
  schema: string,
  only: { table?: string; limit?: number } = {}
): Promise<VersionInfo[]> {
  // The tables are named first, so that the barrier of the versions' view is passed only by
  // the versions of these: a condition with a query in it would be held back behind it.
  const tables = await db.query<{ oid: string }>(
    `SELECT c.oid::text AS oid FROM pg_class c
      WHERE c.relnamespace = to_regnamespace(quote_ident($1::text))
        AND ($2::text IS NULL OR c.relname = $2::text)`,
    [schema, only.table ?? null]
  )
  const result = await db.query<VersionInfo>(
    `SELECT * FROM (
       SELECT ${versionColumns},
              lead(data) OVER (PARTITION BY relation, id ORDER BY since) AS next
         FROM platform.row_versions WHERE relation = ANY ($1::oid[])) v
      ORDER BY until DESC LIMIT $2`,
    [`{${tables.rows.map((t) => t.oid).join(',')}}`, Math.min(only.limit ?? 100, 500)]
  )
  return result.rows
}

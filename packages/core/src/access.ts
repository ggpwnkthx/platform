import { type Db, read } from './db.ts'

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
/**
 * The roles the caller may see: the people who sign in, and the groups that hold what they
 * may do. PostgreSQL says who may see them.
 */
export const visibleRoles = (db: Db) =>
  read<RoleInfo>(
    db,
    `SELECT r.*, pg_has_role(r.name::name, 'MEMBER WITH ADMIN OPTION') AS admits
       FROM platform.visible_roles() r ORDER BY r.name`
  )
/** The roles and memberships the caller may see: the platform's functions answer for them. */
export const roles = async (db: Db) => ({
  roles: await visibleRoles(db),
  memberships: await read<MembershipInfo>(db, 'SELECT * FROM platform.visible_memberships()'),
})

/** Row policies, and whether each applies to the caller by name, through a group or as PUBLIC. */
export const policies = (db: Db, schema: string, table: string) =>
  read<PolicyInfo>(
    db,
    'SELECT * FROM platform.access_policies WHERE schema = $1 AND "table" = $2 ORDER BY 3',
    [schema, table]
  )

/** The grants of a table and its columns, or of the schema itself (no table), from the ACLs. */
export const grants = (db: Db, schema: string, table: string | null) =>
  read<GrantInfo>(
    db,
    `SELECT * FROM platform.access_grants
      WHERE schema = $1 AND "table" IS NOT DISTINCT FROM $2::text
      ORDER BY "column" NULLS FIRST, grantee, privilege`,
    [schema, table]
  )

/**
 * What each role may do in a schema: PostgreSQL's own answer for that role, so a right
 * held through a group or through PUBLIC counts.
 */
export const reach = (db: Db, schema: string, only: { role?: string } = {}) =>
  read<ReachInfo>(db, 'SELECT * FROM platform.reach($1, $2)', [schema, only.role ?? null])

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

/** The kept versions of one row that the reader may read, newest first. */
export const rowVersions = (db: Db, schema: string, table: string, id: string) =>
  read<VersionInfo>(
    db,
    `SELECT schema_name AS schema, table_name AS table, id::text AS id, version::int AS version,
            since::text AS since, until::text AS until, ended_by, ended_how, data,
            lag(data) OVER (ORDER BY since DESC) AS next
       FROM platform.row_versions
      WHERE relation = to_regclass(format('%I.%I', $1::text, $2::text)) AND id = $3::uuid
      ORDER BY since DESC`,
    [schema, table, id]
  )

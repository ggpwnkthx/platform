import type { RoleInfo } from '../access.ts'
export interface Identity {
  username: string
  effective_role: string
  database: string
  platform_version: string | null
  server_version: string
  can_create_schema: boolean
  is_operator: boolean
  /** The roles the caller may admit members to. */
  admits: string[]
}
export interface SchemaInfo {
  name: string
  owner: string
  kind: 'user' | 'system'
  can_create: boolean
  can_alter: boolean
  can_grant: boolean
}
export interface TableInfo {
  schema: string
  name: string
  kind: string
  rls: boolean
  force_rls: boolean
  owner: string
  comment: string | null
  system: boolean
  can_select: boolean
  can_insert: boolean
  can_update: boolean
  can_delete: boolean
  can_truncate: boolean
  /** Whether the platform keeps the versions of its rows. */
  keeps_versions: boolean
  can_alter: boolean
  can_grant: boolean
}
export interface ColumnInfo {
  schema: string
  table: string
  name: string
  position: number
  type: string
  required: boolean
  default: string | null
  comment: string | null
  generated: string | null
  identity: string | null
  can_select: boolean
  can_insert: boolean
  can_update: boolean
}
export interface RelationInfo {
  schema: string
  table: string
  column: string
  target_schema: string
  target_table: string
  /**
   * The column of the target the key points at. Usually `id`, but a key made by hand may
   * point at any other column — a natural key, say — and the platform reads the key as it
   * is written rather than assuming the target's `id`.
   */
  target_column: string
  on_delete: string
}
/** An index PostgreSQL holds: the columns it covers, and whether it refuses duplicates. */
export interface IndexInfo {
  schema: string
  table: string
  name: string
  columns: string[]
  unique: boolean
  /** The key of the table itself: the index every row is found by. */
  primary: boolean
}
/** One side of a join: its key, and the row the key points at. */
export type JoinSide = Pick<
  RelationInfo,
  'column' | 'target_schema' | 'target_table' | 'target_column'
>
/**
 * A table that joins two others: two foreign keys, one to each, and a unique index over
 * both. The pair is what a link is, and the index is what makes it a link and not a copy.
 */
export interface JoinInfo {
  schema: string
  table: string
  left: JoinSide
  right: JoinSide
  /**
   * The columns the link carries beside its two keys: what the link is worth, or when it
   * began. They are written by the database, not by the link, so each is nullable or has
   * a default of its own.
   */
  payload: string[]
}
export interface ConstraintInfo {
  schema: string
  table: string
  name: string
  type: string
  definition: string
  columns: string[]
  /** For a foreign key: the table it points at. A key over several columns points
   * at one table too, and is read as a constraint rather than as a relation. */
  target_schema?: string | null
  target_table?: string | null
  /** For a foreign key: the column of the target its first column points at. */
  target_column?: string | null
  /** For a foreign key: the letter PostgreSQL keeps the delete rule by. */
  on_delete?: string | null
  /** For a foreign key: the letter it keeps the update rule by. */
  on_update?: string | null
  /** Whether the rows already there were checked: false for one added NOT VALID. */
  validated?: boolean
  deferrable?: boolean
}
/** An index as PostgreSQL would write it again, whatever its method or its predicate. */
export interface IndexDefinition {
  schema: string
  table: string
  name: string
  definition: string
  unique: boolean
  primary: boolean
  valid: boolean
  /** The index a unique key or an exclusion is held by: it goes with its constraint. */
  backs_constraint: boolean
}
export interface TypeInfo {
  name: string
  schema: string
  bare: string
  label: string
  kind: string
}
/** A view of a schema: what it is, and how it is written. */
export interface ViewInfo {
  schema: string
  name: string
  kind: string
  definition: string
  security_invoker: boolean
  /** A materialized view that has never been refreshed holds no rows. */
  populated: boolean
}

/** A routine of a schema: a function or a procedure, and the arguments that name it. */
export interface RoutineInfo {
  schema: string
  name: string
  signature: string
  arguments: string
  returns: string | null
  kind: string | null
  language: string
  /** It runs with the rights of whoever owns it, not of whoever calls it. */
  security_definer: boolean
  /** immutable, stable or volatile: what the planner may assume of its result. */
  volatility: string | null
  owner: string
  comment: string | null
  body: string | null
  can_execute: boolean
  can_alter: boolean
}

/** A sequence of a schema: what it counts, and by how much. */
export interface SequenceInfo {
  schema: string
  name: string
  type: string
  start: string
  increment: string
  owner: string
  can_use: boolean
  can_alter: boolean
}

/** A trigger of a table: the function it calls, and whether it fires. */
export interface TriggerInfo {
  schema: string
  table: string
  name: string
  definition: string
  function: string
  enabled: boolean
}

/** A default grant: what a role is given on the things made later. */
export interface DefaultGrantInfo {
  for_role: string
  schema: string | null
  objects: string
  grantee: string
  privilege: string
  grantable: boolean
}

/** A grant on a thing that is not a table: a sequence, a routine, a type. */
export interface ObjectGrantInfo {
  schema: string
  objects: string
  name: string
  grantee: string
  privilege: string
  grantable: boolean
}

export interface Catalog {
  schemas: SchemaInfo[]
  tables: TableInfo[]
  columns: ColumnInfo[]
  relations: RelationInfo[]
  constraints: ConstraintInfo[]
  types: TypeInfo[]
  indexes: IndexInfo[]
  joins: JoinInfo[]
  views: ViewInfo[]
  routines: RoutineInfo[]
  sequences: SequenceInfo[]
  triggers: TriggerInfo[]
  defaultGrants: DefaultGrantInfo[]
  objectGrants: ObjectGrantInfo[]
  /** The roles the caller may see: the people and the groups. */
  roles: RoleInfo[]
  /** The column each table is known by, where its owner named one (`schema.table`). */
  display?: Record<string, string>
}
export const systemSchema = 'platform'

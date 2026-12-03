import type { RoleInfo } from '../access.ts'
import type { Db } from '../db.ts'
import { joinsOf } from './joins.ts'
import type {
  Catalog,
  ColumnInfo,
  ConstraintInfo,
  Identity,
  IndexInfo,
  IndexDefinition,
  RelationInfo,
  RoutineInfo,
  SchemaInfo,
  SequenceInfo,
  TableInfo,
  TriggerInfo,
  TypeInfo,
  ViewInfo,
} from './types.ts'
import type { DefaultGrantInfo, ObjectGrantInfo } from './grants.ts'

/** Who the session is, and what PostgreSQL says they may do with the database itself. */
export async function identity(db: Db): Promise<Identity> {
  return (await db.query<Identity>('SELECT * FROM platform.session')).rows[0]!
}

/**
 * The catalog as the caller may see it. The questions are the platform's views (this
 * package's `migrations/0001_platform.sql`), which ask PostgreSQL's own privilege functions:
 * psql reads the same answers from the same views.
 */
export async function catalog(db: Db): Promise<Catalog> {
  const rows = async <T>(text: string) => (await db.query<T>(text)).rows
  const schemas = await rows<SchemaInfo>(
    `SELECT name, owner, kind, can_create, can_alter, can_grant FROM platform.catalog_schemas ORDER BY kind DESC, name`
  )
  const tables = await rows<TableInfo>('SELECT * FROM platform.catalog_tables ORDER BY 1, 2')
  const visible = new Set(tables.map((t) => `${t.schema}.${t.name}`))
  const inView = async <T extends { schema: string; table: string }>(view: string, order: string) =>
    (await rows<T>(`SELECT * FROM platform.${view} ORDER BY ${order}`)).filter((row) =>
      visible.has(`${row.schema}.${row.table}`)
    )
  const columns = await inView<ColumnInfo>('catalog_columns', '1, 2, position')
  const constraints = await inView<ConstraintInfo>('catalog_constraints', '1, 2, 3')
  const indexes = await inView<IndexInfo>('catalog_indexes', '1, 2, 3')
  // A relation is a foreign key over one column: the column points at one row of another table.
  const relations: RelationInfo[] = constraints
    .filter((c) => c.type === 'f' && c.columns.length === 1 && c.target_table)
    .map((c) => ({
      schema: c.schema,
      table: c.table,
      column: c.columns[0]!,
      target_schema: c.target_schema!,
      target_table: c.target_table!,
      target_column: c.target_column ?? 'id',
      on_delete: c.on_delete ?? 'a',
    }))
  return {
    schemas,
    tables,
    columns,
    relations,
    constraints,
    types: await rows<TypeInfo>('SELECT * FROM platform.catalog_types ORDER BY 1, 2'),
    indexes,
    joins: joinsOf(relations, indexes, columns),
    views: await rows<ViewInfo>('SELECT * FROM platform.catalog_views ORDER BY 1, 2'),
    routines: await rows<RoutineInfo>('SELECT * FROM platform.catalog_routines ORDER BY 1, 2'),
    sequences: await rows<SequenceInfo>('SELECT * FROM platform.catalog_sequences ORDER BY 1, 2'),
    triggers: await rows<TriggerInfo>('SELECT * FROM platform.catalog_triggers ORDER BY 1, 2'),
    defaultGrants: await rows<DefaultGrantInfo>(
      'SELECT * FROM platform.access_default_grants ORDER BY 1, 2, 4'
    ),
    objectGrants: await rows<ObjectGrantInfo>(
      'SELECT * FROM platform.access_object_grants ORDER BY 1, 3, 4'
    ),
    // The roles the caller may see: the people who sign in, and the groups that hold what
    // they may do. PostgreSQL says who may see them.
    roles: await rows<RoleInfo>(
      `SELECT r.*, pg_has_role(r.name::name, 'MEMBER WITH ADMIN OPTION') AS admits
         FROM platform.visible_roles() r ORDER BY r.name`
    ),
  }
}

export async function indexDefinitions(db: Db, schema: string, table: string) {
  return (
    await db.query<IndexDefinition>(
      'SELECT * FROM platform.catalog_index_definitions WHERE schema = $1 AND "table" = $2 ORDER BY name',
      [schema, table]
    )
  ).rows
}

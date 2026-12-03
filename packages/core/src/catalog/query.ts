import { visibleRoles } from '../access.ts'
import { type Db, read } from '../db.ts'
import { joinTables } from './joins.ts'
import type {
  Catalog,
  ColumnInfo,
  ConstraintInfo,
  Identity,
  IndexDefinition,
  IndexInfo,
  RelationInfo,
  SchemaInfo,
  TableInfo,
} from './types.ts'

/** Who the session is, and what PostgreSQL says they may do with the database itself. */
export const identity = async (db: Db) =>
  (await read<Identity>(db, 'SELECT * FROM platform.session'))[0]!

/**
 * The catalog as the caller may see it. The questions are the platform's views (this
 * package's `migrations/0001_platform.sql`), which ask PostgreSQL's own privilege functions:
 * psql reads the same answers from the same views.
 */
export async function catalog(db: Db): Promise<Catalog> {
  const view = <T>(name: string, order = '1, 2') =>
    read<T>(db, `SELECT * FROM platform.${name} ORDER BY ${order}`)
  const tables = await view<TableInfo>('catalog_tables')
  const visible = new Set(tables.map((t) => `${t.schema}.${t.name}`))
  const inView = async <T extends { schema: string; table: string }>(name: string, order: string) =>
    (await view<T>(name, order)).filter((row) => visible.has(`${row.schema}.${row.table}`))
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
    schemas: await read<SchemaInfo>(
      db,
      'SELECT name, owner, kind, can_create, can_alter, can_grant FROM platform.catalog_schemas ORDER BY kind DESC, name'
    ),
    tables,
    columns,
    relations,
    constraints,
    types: await view('catalog_types'),
    indexes,
    joins: joinTables(relations, indexes, columns),
    views: await view('catalog_views'),
    routines: await view('catalog_routines'),
    sequences: await view('catalog_sequences'),
    triggers: await view('catalog_triggers'),
    defaultGrants: await view('access_default_grants', '1, 2, 4'),
    objectGrants: await view('access_object_grants', '1, 3, 4'),
    roles: await visibleRoles(db),
  }
}

export const indexDefinitions = (db: Db, schema: string, table: string) =>
  read<IndexDefinition>(
    db,
    'SELECT * FROM platform.catalog_index_definitions WHERE schema = $1 AND "table" = $2 ORDER BY name',
    [schema, table]
  )

import { id, list, lit, pgName, sql, stmt, text } from './kit.ts'
import { columnSql, type ColumnSpec, type OnDelete, onDeleteActions } from './column.ts'
import { commentOn, dropOf, kindName } from './kinds.ts'
import { columnTarget, columnViewsStatement, metadataStatement, renderersKey } from './metadata.ts'
export * from './column.ts'

export const relationStatement = (
  schema: string,
  table: string,
  column: string,
  related: string,
  onDelete: OnDelete = 'restrict',
  name?: string
) =>
  stmt`ALTER TABLE ${id(schema, table)} ADD CONSTRAINT ${id(
    name ?? pgName(`${table}_${column}_fkey`)
  )} FOREIGN KEY (${id(column)}) REFERENCES ${id(schema, related)} (id) ON DELETE ${sql.raw(onDeleteActions[onDelete] ?? 'RESTRICT')}`

/**
 * The index a foreign key needs: PostgreSQL makes no index for the key it does not make.
 * Without it, every row that points at this one is found by a scan of the whole table,
 * and the same is true of the parent that goes away.
 */
export const relationIndexStatement = (schema: string, table: string, column: string) =>
  stmt`CREATE INDEX ON ${id(schema, table)} (${id(column)})`

/**
 * The columns whose lookups a unique index already serves: the first column of a pair that
 * is unique together is found by that index, and needs no index of its own.
 */
export const coveredByUnique = (groups: readonly (readonly string[])[]) =>
  new Set(groups.filter((group) => group.length > 1).map((group) => group[0]!))

/** Everything a new column is: the column, its index, its key, its note and its sayings. */
export function columnStatements(
  schema: string,
  table: string,
  column: ColumnSpec,
  withRelation = true,
  withIndex = true
): string[] {
  const target = columnTarget(schema, table, column.name)
  const out = [stmt`ALTER TABLE ${id(schema, table)} ADD COLUMN ${columnSql(column)}`]
  if (column.indexed && !column.unique)
    out.push(stmt`CREATE INDEX ON ${id(schema, table)} (${id(column.name)})`)
  if (column.relation && withRelation) {
    out.push(relationStatement(schema, table, column.name, column.relation, column.onDelete))
    // The key is indexed, unless an index over the column is already made for it.
    if (withIndex && !column.indexed) out.push(relationIndexStatement(schema, table, column.name))
  }
  if (column.note?.trim())
    out.push(
      stmt`COMMENT ON COLUMN ${id(schema, table, column.name)} IS ${lit(column.note.trim())}`
    )
  // A column that says nothing appears everywhere: only what narrows that is written.
  if (Object.keys(column.views ?? {}).length) out.push(columnViewsStatement(target, column.views))
  if (column.renderers && Object.keys(column.renderers).length)
    out.push(metadataStatement(target, renderersKey, column.renderers))
  return out
}
export const createTableStatements = (schema: string, name: string): string[] => [
  stmt`SELECT platform.create_table(${lit(schema)}, ${lit(name)})`,
]
/** A table made another way keeps the versions of its rows from now on, as a new one does. */
export const keepVersionsStatement = (schema: string, name: string) =>
  stmt`SELECT platform.keep_versions(${lit(text(id(schema, name)))})`
export const dropColumnStatement = (schema: string, table: string, column: string) =>
  dropOf({ kind: 'column', schema, table, name: column })
/** The columns that are unique together: an index PostgreSQL holds, or a pair a join needs. */
export const uniqueIndexStatement = (schema: string, table: string, columns: string[]) =>
  stmt`CREATE UNIQUE INDEX ON ${id(schema, table)} (${list(columns.map((column) => id(column)))})`

export const dropTableStatement = (schema: string, table: string, kind = 'r') =>
  dropOf({ kind: kindName(kind), schema, name: table })
export const commentTableStatement = (schema: string, table: string, note: string, kind = 'r') =>
  commentOn({ kind: kindName(kind), schema, name: table }, note)

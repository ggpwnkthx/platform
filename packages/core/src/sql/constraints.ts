import { type OnDelete, onDeleteActions } from './column.ts'
import { dropOf } from './kinds.ts'
import { id, InvalidName, list, objectName, pgName, type Sql, sql, stmt } from './kit.ts'

/**
 * The constraints a table holds, and the statements that make and take them away.
 *
 * PostgreSQL keeps them: a check, a unique key, a foreign key. The platform names them the
 * way PostgreSQL names its own, so a constraint written here and one written by hand read
 * the same in the catalog.
 */

/** The name PostgreSQL gives a unique key: the table, its columns, and `_key`. */
export const uniqueName = (table: string, columns: string[]) =>
  pgName(`${table}_${columns.join('_')}_key`)
/** The name PostgreSQL gives a foreign key: the table, the column, and `_fkey`. */
export const foreignKeyName = (table: string, column: string) => pgName(`${table}_${column}_fkey`)
/** The name PostgreSQL gives an index: the table, its columns, and `_idx`. */
export const indexName = (table: string, columns: string[]) =>
  pgName(`${table}_${columns.join('_')}_idx`)

const constraint = (schema: string, table: string, name: string, rule: Sql) =>
  stmt`ALTER TABLE ${id(schema, table)} ADD CONSTRAINT ${id(objectName(name, 'constraint'))} ${rule}`
const names = (columns: string[]) => {
  if (!columns.length) throw new InvalidName('Choose at least one column.')
  return list(columns.map((column) => id(column)))
}

/** A unique key over one or more columns: the row is held once. */
export const uniqueConstraintStatement = (
  schema: string,
  table: string,
  columns: string[],
  name = uniqueName(table, columns)
) => constraint(schema, table, name, sql`UNIQUE (${names(columns)})`)

/** The key of the table itself: the row is found by it, and it may not be empty. */
export const primaryKeyStatement = (
  schema: string,
  table: string,
  columns: string[],
  name = pgName(`${table}_pkey`)
) => constraint(schema, table, name, sql`PRIMARY KEY (${names(columns)})`)

/**
 * A check: the expression PostgreSQL tests every row by. The expression is the owner's own
 * SQL, as a policy's is, and PostgreSQL is the judge of what it may hold.
 */
export const checkConstraintStatement = (
  schema: string,
  table: string,
  expression: string,
  name = pgName(`${table}_check`)
) => {
  if (!expression.trim()) throw new InvalidName('Say what the check tests.')
  return constraint(schema, table, name, sql`CHECK (${sql.raw(expression.trim())})`)
}

/** A foreign key: the row this one points at, and what happens when that row goes. */
export const foreignKeyStatement = (
  schema: string,
  table: string,
  column: string,
  target: { schema: string; table: string },
  onDelete: OnDelete = 'restrict',
  name = foreignKeyName(table, column)
) =>
  constraint(
    schema,
    table,
    name,
    sql`FOREIGN KEY (${id(column)}) REFERENCES ${id(target.schema, target.table)} (id) ON DELETE ${sql.raw(
      onDeleteActions[onDelete] ?? 'RESTRICT'
    )}`
  )

/** A constraint taken away: the rows are left, and the rule with them. */
export const dropConstraintStatement = (schema: string, table: string, name: string) =>
  dropOf({ kind: 'constraint', schema, table, name })

/** An index taken away. The rows are left; only the way to them is. */
export const dropIndexStatement = (schema: string, name: string) =>
  stmt`DROP INDEX ${id(schema, name)}`

export const indexMethods = ['btree', 'hash', 'gin', 'gist', 'spgist', 'brin'] as const
/** An index as PostgreSQL allows one: over columns, of a method, and partial. */
export interface IndexDraft {
  columns?: string[]
  unique?: boolean
  method?: (typeof indexMethods)[number]
  /** Only the rows this SQL holds for are in it. */
  where?: string
  name?: string
}
export function indexDraftStatement(schema: string, table: string, draft: IndexDraft) {
  const columns = draft.columns ?? []
  if (!columns.length) throw new InvalidName('Choose at least one column.')
  const method = draft.method ?? 'btree'
  if (!indexMethods.includes(method)) throw new InvalidName(`${method} is not an index method`)
  const where = draft.where?.trim()
  return stmt`CREATE ${sql.raw(draft.unique ? 'UNIQUE ' : '')}INDEX ${id(
    objectName(draft.name?.trim() || indexName(table, columns), 'index')
  )} ON ${id(schema, table)}${sql.raw(method === 'btree' ? '' : ` USING ${method}`)} (${list(
    columns.map((column) => id(column))
  )})${sql.raw(where ? ` WHERE ${where}` : '')}`
}

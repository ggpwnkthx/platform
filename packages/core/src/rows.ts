import { ident } from './sql/kit.ts'
import { sql } from 'kysely'
import type { Db } from './db.ts'
import { k } from './rows/k.ts'
import { run } from './rows/query.ts'
import { predicate } from './rows/conditions.ts'
import type { Filter, RelationReach } from './rows/query.ts'

export {
  countLinked,
  insertRowWithLinks,
  linkedRows,
  setLinks,
} from './rows/links.ts'
export { namesOf } from './rows/names.ts'

export interface RowQuery {
  schema: string
  table: string
  columns: string[]
  searchable?: string[]
  filter?: Filter
  /** How each relation of the table is reached, for the conditions that cross one. */
  reaches?: Record<string, RelationReach>
  search?: string
  /** Column names; a leading `-` sorts descending. */
  sort?: string[]
  limit: number
  offset?: number
}
/** A page of rows and the count of rows the same predicate allows under row security. */
export async function selectRows(db: Db, q: RowQuery) {
  const where = predicate({
    filter: q.filter ?? {},
    search: q.search ?? '',
    searchable: q.searchable ?? [],
    base: { schema: q.schema, table: q.table },
    reaches: q.reaches ?? {},
  })
  let page = k.withSchema(q.schema).selectFrom(q.table).select(q.columns).where(where)
  for (const name of q.sort ?? [])
    page = page.orderBy(name.replace(/^-/, ''), (o) =>
      (name.startsWith('-') ? o.desc() : o.asc()).nullsLast()
    )
  const rows = await run(db, page.limit(q.limit).offset(q.offset ?? 0))
  const counted = await run<{ total: number }>(
    db,
    k
      .withSchema(q.schema)
      .selectFrom(q.table)
      .select(sql<number>`count(*)::int`.as('total'))
      .where(where)
  )
  return { rows: rows.rows, total: counted.rows[0]?.total ?? 0 }
}

export async function selectRow(
  db: Db,
  schema: string,
  table: string,
  columns: string[],
  id: string
) {
  const found = await run(
    db,
    k.withSchema(schema).selectFrom(table).select(columns).where('id', '=', id)
  )
  return found.rows[0] ?? null
}

// Writes carry no RETURNING: the right to write a column is not a right to read it back.
export async function insertRow(db: Db, schema: string, table: string, values: object) {
  const into = k.withSchema(schema).insertInto(table)
  const query = Object.keys(values).length ? into.values(values) : into.defaultValues()
  return (await run(db, query)).rowCount ?? 0
}

/** An update made from a row the reader opened is guarded by the version they saw. */
export async function updateRow(
  db: Db,
  schema: string,
  table: string,
  id: string,
  values: object,
  version?: number | string
) {
  if (!Object.keys(values).length) return 0
  let query = k.withSchema(schema).updateTable(table).set(values).where('id', '=', id)
  if (version !== undefined) query = query.where('version', '=', version)
  return (await run(db, query)).rowCount ?? 0
}
export async function deleteRow(
  db: Db,
  schema: string,
  table: string,
  id: string,
  version?: number | string
) {
  let query = k.withSchema(schema).deleteFrom(table).where('id', '=', id)
  if (version !== undefined) query = query.where('version', '=', version)
  return (await run(db, query)).rowCount ?? 0
}

/**
 * The statement that writes a row, and the values it holds. What is shown before it runs is
 * what runs: the statement with its placeholders, and the values listed under it.
 *
 * The statement is in the platform's own voice, not the builder's: a keyword is a keyword.
 */
export interface Statement {
  sql: string
  parameters: readonly unknown[]
}

export function insertStatement(schema: string, table: string, values: object): Statement {
  const held = Object.entries(values)
  const columns = held.map(([column]) => ident(column))
  const places = held.map((_, at) => `$${at + 1}`)
  return {
    sql: `INSERT INTO ${ident(schema, table)} (${columns.join(', ')}) VALUES (${places.join(', ')})`,
    parameters: held.map(([, value]) => value),
  }
}

export function updateStatement(
  schema: string,
  table: string,
  key: string,
  values: object,
  version?: number | string
): Statement {
  const held = Object.entries(values)
  const parameters: unknown[] = held.map(([, value]) => value)
  const sets = held.map(([column], at) => `${ident(column)} = $${at + 1}`)
  const where = [`${ident('id')} = $${parameters.length + 1}`]
  parameters.push(key)
  if (version !== undefined) {
    where.push(`${ident('version')} = $${parameters.length + 1}`)
    parameters.push(version)
  }
  return {
    sql: `UPDATE ${ident(schema, table)} SET ${sets.join(', ')} WHERE ${where.join(' AND ')}`,
    parameters,
  }
}

export function deleteStatement(
  schema: string,
  table: string,
  key: string,
  version?: number | string
): Statement {
  const parameters: unknown[] = [key]
  const where = [`${ident('id')} = $1`]
  if (version !== undefined) {
    where.push(`${ident('version')} = $2`)
    parameters.push(version)
  }
  return { sql: `DELETE FROM ${ident(schema, table)} WHERE ${where.join(' AND ')}`, parameters }
}

/**
 * The rows of a table counted by the value of a column: the groups, and how many rows each
 * holds. PostgreSQL counts them under the reader's own rights, so a group they may not read
 * is not counted at all.
 */
export async function groupCounts(
  db: Db,
  schema: string,
  table: string,
  column: string
): Promise<Record<string, number>> {
  const found = await db.query<{ key: string; total: number }>(
    `SELECT ${ident(column)}::text AS key, count(*)::int AS total
       FROM ${ident(schema, table)}
      WHERE ${ident(column)} IS NOT NULL
      GROUP BY ${ident(column)}
      ORDER BY 1`,
    []
  )
  return Object.fromEntries(found.rows.map((row) => [row.key, row.total]))
}

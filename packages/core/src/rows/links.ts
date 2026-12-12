import { sql } from 'kysely'
import { columnsOf } from '../catalog/labels.ts'
import type { Catalog } from '../catalog/types.ts'
import type { Db } from '../db.ts'
import type { Statement } from '../rows.ts'
import { id, ident } from '../sql/kit.ts'
import { k, tableOf } from './k.ts'
import { namesOf } from './names.ts'
import { asText, type RelationPath, run } from './query.ts'

/**
 * The links of a row: the rows it is linked to, through a join table or through the
 * table of children. The same path reads them, writes them, and filters by them.
 */

/**
 * The rows a row is linked to: the ids of the other side, the names they are known by, and
 * what each link carries beside its two keys, when it carries anything.
 */
export async function linkedRows(db: Db, catalog: Catalog, path: RelationPath, baseId: string) {
  // The payload is read only where the reader may read it: a column they may not see is
  // not named in the statement, which PostgreSQL would refuse.
  const payload = (path.payload ?? []).filter((column) =>
    columnsOf(catalog, path.schema, path.table).some((one) => one.name === column && one.can_select)
  )
  const links = await run<Record<string, unknown>>(
    db,
    k
      .selectFrom(tableOf(path.schema, path.table))
      .select([
        asText(path.target).as('id'),
        // Each column of the link is one name, whatever it is called.
        ...payload.map((column) => sql.id(column).as(column)),
      ])
      .where(sql.id(path.fk), '=', baseId)
  )
  const names = await namesOf(
    db,
    catalog,
    path.target_schema,
    path.target_table,
    links.rows.map((row) => String(row.id)),
    path.target_column
  )
  return links.rows.map((row) => ({
    id: String(row.id),
    label: names.find((one) => one.id === String(row.id))?.label ?? String(row.id),
    payload: payload.length
      ? Object.fromEntries(payload.map((column) => [column, row[column]]))
      : null,
  }))
}

/**
 * The statements that write the links of a row, and the values they hold: the rows to add,
 * and the rows to take away. The difference from what the reader saw is what is shown,
 * and what is shown is what runs.
 */
export function linkStatements(
  path: RelationPath,
  base: string,
  added: string[],
  removed: string[]
): Statement[] {
  const [table, fk, target] = [ident(path.schema, path.table), ident(path.fk), ident(path.target)]
  const write = (sql: string) => (value: string) => ({ sql, parameters: [base, value] })
  return [
    ...added.map(
      write(`INSERT INTO ${table} (${fk}, ${target})
            VALUES ($1, $2) ON CONFLICT DO NOTHING`)
    ),
    ...removed.map(
      write(`DELETE FROM ${table}
            WHERE ${fk} = $1 AND ${target} = $2`)
    ),
  ]
}

export function rowInsert(schema: string, table: string, values: object) {
  const held = Object.entries(values)
  return held.length
    ? sql`INSERT INTO ${id(schema, table)} (${sql.join(held.map(([column]) => id(column)))}) VALUES (${sql.join(held.map(([, value]) => sql.val(value)))})`
    : sql`INSERT INTO ${id(schema, table)} DEFAULT VALUES`
}

export function insertStatement(schema: string, table: string, values: object): Statement {
  const { sql, parameters } = rowInsert(schema, table, values).compile(k)
  return { sql, parameters }
}

/**
 * The statement that makes a row and answers with it: what a row made at once is undone
 * by, for taking it back is a DELETE of the row it made, and the key is only known to the
 * row itself. Every column of the new row is answered with, so that a relation that takes
 * rows without an `id` of its own is still made.
 */
export function insertReturningStatement(schema: string, table: string, values: object): Statement {
  return sql`WITH new_row AS (${rowInsert(schema, table, values)} RETURNING *) SELECT * FROM new_row`.compile(
    k
  )
}

/**
 * The statement that makes a row with its links, as one statement: the new row's id never
 * leaves it, and the links to it are written in the same breath. The links are rows of the
 * join table, and the pair is unique, so a link written twice is one link.
 */
export function insertWithLinksStatement(
  schema: string,
  table: string,
  values: object,
  links: { path: RelationPath; ids: string[] }[]
): Statement {
  const insert = rowInsert(schema, table, values)
  const wanted = links.flatMap(({ path, ids }) => ids.filter(Boolean).map((one) => ({ path, one })))
  if (!wanted.length) return insert.compile(k)
  const ctes = wanted.map(
    ({ path, one }, at) =>
      sql`${sql.id(`link_${at + 1}`)} AS (INSERT INTO ${sql.id(path.schema, path.table)} (${sql.id(path.fk)}, ${sql.id(
        path.target
      )}) SELECT new_row.id, ${sql.val(one)} FROM new_row ON CONFLICT DO NOTHING)`
  )
  return sql`WITH ${sql.join([sql`new_row AS (${insert} RETURNING id)`, ...ctes])} SELECT 1`.compile(
    k
  )
}

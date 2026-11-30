import { inboundRelations } from '../catalog/relations.ts'
import { labelColumn } from '../catalog/labels.ts'
import type { Catalog } from '../catalog/types.ts'
import type { Db } from '../db.ts'
import { k } from './k.ts'
import { asText, run } from './query.ts'

/**
 * The rows that point at a row: the children of every relation that points at it. A row
 * is read one way and written another, and the other way is what a reader asks for when
 * they open a row and want to know what stands on it.
 *
 * The catalog holds every foreign key the reader may see, so the other way is the first
 * read backwards: nothing else is asked of PostgreSQL.
 */

/** A row that points at another row: its id, and the name it is known by. */
export interface PointingRow {
  id: string
  label: string
}

/** The rows that point at a row, under the relation they point through. */
export interface Pointing {
  schema: string
  table: string
  /** The column of the child that holds the key. */
  column: string
  rows: PointingRow[]
}

/**
 * The rows that point at a row, under every relation that points at it. A relation whose
 * key points at a column other than `id` is followed as it is written: the value of that
 * column is what the children hold, not the row's id.
 */
export async function pointingRows(
  db: Db,
  catalog: Catalog,
  schema: string,
  table: string,
  id: string
): Promise<Pointing[]> {
  const relations = inboundRelations(catalog, schema, table)
  if (!relations.length) return []
  const out: Pointing[] = []
  for (const relation of relations) {
    const key = await heldValue(db, schema, table, id, relation.target_column)
    if (key === null) continue
    const label = labelColumn(catalog, relation.schema, relation.table)
    // A row the reader may not read is not read: PostgreSQL refuses the statement, and
    // the rows that point here are not said to be none of them.
    const rows = await run<{ id: string; label: string }>(
      db,
      k
        .withSchema(relation.schema)
        .selectFrom(relation.table)
        .select([asText('id').as('id'), (label ? asText(label) : asText('id')).as('label')])
        .where(asText(relation.column), '=', key)
    ).catch(() => null)
    if (!rows) continue
    const held = rows.rows.map((row) => ({ id: String(row.id), label: String(row.label) }))
    // A relation with no row behind it says nothing: the reader is told what stands on
    // the row, not every relation that could stand on it.
    if (!held.length) continue
    out.push({
      schema: relation.schema,
      table: relation.table,
      column: relation.column,
      rows: held,
    })
  }
  return out
}

/**
 * The value the children of a relation hold: the row's own `id`, or the value of the
 * column its key points at, when the key points at another column.
 */
async function heldValue(
  db: Db,
  schema: string,
  table: string,
  id: string,
  target: string
): Promise<string | null> {
  if (target === 'id') return id
  const held = await run<{ value: string }>(
    db,
    k.withSchema(schema).selectFrom(table).select(asText(target).as('value')).where('id', '=', id)
  ).catch(() => null)
  const value = held?.rows[0]?.value
  return value === undefined ? null : String(value)
}

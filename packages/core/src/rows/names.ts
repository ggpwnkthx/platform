import { labelColumn } from '../catalog/labels.ts'
import type { Catalog } from '../catalog/types.ts'
import type { Db } from '../db.ts'
import { k, tableOf } from './k.ts'
import { asText, pattern, run } from './query.ts'

/** A row as another row names it: its key, and the name it is known by. */
export type Named = { id: string; label: string }

/**
 * The rows of a table by key and name. The key is the column a foreign key points at:
 * usually `id`, but a key made by hand may point at another column, and the row is found by
 * that one. The name is the column the row is known by, or the key where there is none.
 */
export function namedRows(catalog: Catalog, schema: string, table: string, column = 'id') {
  const label = asText(labelColumn(catalog, schema, table) ?? column)
  const rows = k
    .selectFrom(tableOf(schema, table))
    .select([asText(column).as('id'), label.as('label')])
  return { label, rows }
}

/** The names of the rows a picker holds, where the reader may read them. */
export async function namesOf(
  db: Db,
  catalog: Catalog,
  schema: string,
  table: string,
  ids: string[],
  column = 'id'
): Promise<Named[]> {
  const wanted = [...new Set(ids.filter((one) => one !== ''))]
  if (!wanted.length) return []
  const found = await run<Named>(
    db,
    namedRows(catalog, schema, table, column).rows.where(asText(column), 'in', wanted)
  ).catch(() => null) // a row policy or a column grant may refuse: the ids are shown instead
  const names = new Map(found?.rows.map((row) => [row.id, row.label]))
  return wanted.map((one) => ({ id: one, label: names.get(one) ?? one }))
}

/** The rows of a table whose name holds the words asked: for choosing the row a key points at. */
export async function findRows(
  db: Db,
  catalog: Catalog,
  schema: string,
  table: string,
  words: string,
  limit = 25,
  column = 'id'
): Promise<Named[]> {
  const { label, rows } = namedRows(catalog, schema, table, column)
  const asked = words.trim()
  const found = asked ? rows.where(label, 'ilike', pattern(asked)) : rows
  return (await run<Named>(db, found.orderBy(label).limit(limit))).rows
}

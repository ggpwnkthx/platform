import { inboundRelations } from '../catalog/relations.ts'
import type { Catalog } from '../catalog/types.ts'
import type { Db } from '../db.ts'
import { k } from './k.ts'
import { type Named, namedRows } from './names.ts'
import { asText, run } from './query.ts'

/**
 * The rows that point at a row, under every relation that points at it: what a reader asks
 * for when they open a row and want to know what stands on it. The catalog holds every
 * foreign key the reader may see, so this is the relation read backwards.
 *
 * A relation whose key points at a column other than `id` is followed as it is written: the
 * value of that column is what the children hold, not the row's id.
 */
export async function pointingRows(
  db: Db,
  catalog: Catalog,
  schema: string,
  table: string,
  id: string
) {
  const out: { schema: string; table: string; column: string; rows: Named[] }[] = []
  for (const relation of inboundRelations(catalog, schema, table)) {
    // The value the children hold: the row's own id, or the column its key points at.
    const key =
      relation.target_column === 'id'
        ? id
        : (
            await run<{ value: string }>(
              db,
              k
                .withSchema(schema)
                .selectFrom(table)
                .select(asText(relation.target_column).as('value'))
                .where('id', '=', id)
            ).catch(() => null)
          )?.rows[0]?.value
    if (key === undefined) continue
    // A row the reader may not read is not read: PostgreSQL refuses the statement, and
    // the rows that point here are not said to be none of them.
    const found = await run<Named>(
      db,
      namedRows(catalog, relation.schema, relation.table).rows.where(
        asText(relation.column),
        '=',
        key
      )
    ).catch(() => null)
    // A relation with no row behind it says nothing: the reader is told what stands on
    // the row, not every relation that could stand on it.
    if (found?.rows.length)
      out.push({
        schema: relation.schema,
        table: relation.table,
        column: relation.column,
        rows: found.rows,
      })
  }
  return out
}

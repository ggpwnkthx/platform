import { labelColumn, selectRows } from '@platform/core'
import { session } from '../session/session.ts'

/**
 * The rows of a table the reader may read, as a chooser may choose from them: the key, and
 * the name the other rows know it by.
 */
export async function rowsOf(schema: string, table: string) {
  const { db, catalog } = session.get()!
  const label = labelColumn(catalog, schema, table)
  const found = await selectRows(db, {
    schema,
    table,
    columns: ['id', ...(label ? [label] : [])],
    limit: 500,
  })
  return found.rows.map((row) => ({
    id: String(row.id ?? ''),
    label: String(row[label ?? 'id'] ?? row.id ?? ''),
  }))
}

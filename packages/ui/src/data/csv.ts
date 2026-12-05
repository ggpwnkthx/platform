import { insertStatement, selectRows } from '@platform/core'
import Papa from 'papaparse'
import type { Statement } from '../change/change.ts'
import type { Signed } from '../session/session.ts'
import { download } from '../ui/download.ts'
import type { Row, Table } from './table.ts'

/** The most rows a file holds: one more is read, so that a longer one is refused, not cut. */
const MOST = 10_000

/** The rows in view as a CSV file: the columns the reader may read, under the filter shown. */
export async function exportCsv(signed: Signed, t: Table, query: Parameters<typeof selectRows>[1]) {
  const { rows } = await selectRows(signed.db, {
    ...query,
    limit: MOST + 1,
    offset: 0,
    count: false,
  })
  // A file that held the first ten thousand rows of a longer read would look like all of them.
  if (rows.length > MOST)
    throw new Error(
      `More than ${MOST.toLocaleString('en-US')} rows: narrow the filter, or export with psql's \\copy.`
    )
  const columns = query.columns
  const text = Papa.unparse({
    fields: columns,
    data: rows.map((row) =>
      columns.map((c) => {
        const v = (row as Row)[c]
        return v !== null && typeof v === 'object' ? JSON.stringify(v) : v
      })
    ),
  })
  download(`${t.schema}.${t.table}.csv`, text, 'text/csv')
}

/**
 * A CSV file as INSERTs, one for each row, matched to the columns the reader may write by
 * name. An empty cell gives nothing, so the column's default applies.
 */
export function importCsv(t: Table, text: string): { statements: Statement[]; skipped: string[] } {
  const parsed = Papa.parse<Record<string, string>>(text, { header: true, skipEmptyLines: true })
  if (parsed.data.length > 1000)
    throw new Error('More than a thousand rows: load a file that large with psql’s \\copy.')
  const writable = new Set(
    t.columns.filter((c) => c.column?.can_insert && !c.computed && !c.system).map((c) => c.name)
  )
  const fields = parsed.meta.fields ?? []
  if (parsed.data.length && !fields.some((field) => writable.has(field)))
    throw new Error('The CSV has no writable columns for this table.')
  return {
    statements: parsed.data.map((record) => {
      const values: Row = {}
      for (const field of fields)
        if (writable.has(field) && record[field] !== undefined && record[field] !== '')
          values[field] = record[field]
      return insertStatement(t.schema, t.table, values)
    }),
    skipped: fields.filter((f) => !writable.has(f)),
  }
}

import { insertStatement, type Reading, rowsStatement, type TableColumn } from '@platform/core'
import Papa from 'papaparse'
import type { Statement } from '../change/change.ts'
import type { Signed } from '../session/session.ts'
import { exportRows } from './export.tsx'
import type { Table } from './table.ts'

/**
 * The rows in view as a CSV file: the columns of the read — the ones in view, in the order
 * they are drawn — under the filter shown and in the order shown. Every row of them is read a
 * batch at a time and written as it is read (`export.tsx`), so that a long table is exported
 * as a short one is.
 */
export const exportCsv = (signed: Signed, t: Table, query: Reading) =>
  exportRows(signed, `${t.schema}.${t.table}.csv`, rowsStatement(query), query.columns)

/** What a CSV file holds for a table: its columns, its rows, and the statements that add them. */
export interface CsvRead {
  /** The file's columns, each with the column of the table it is written to, where there is one. */
  fields: { name: string; column: TableColumn | null }[]
  /** The rows of the file, as they are written: only the columns that are written. */
  rows: Record<string, string>[]
  /** One INSERT for each row. */
  statements: Statement[]
  /** The file's columns that are not written, because the table has no such column to write. */
  skipped: string[]
}

/**
 * A CSV file read as rows to add: matched to the columns the reader may write by name. An
 * empty cell gives nothing, so the column's default applies.
 */
export function readCsv(t: Table, text: string): CsvRead {
  const parsed = Papa.parse<Record<string, string>>(text, { header: true, skipEmptyLines: true })
  if (parsed.data.length > 1000)
    throw new Error(
      `This file holds ${parsed.data.length.toLocaleString('en-US')} rows, and more than a thousand are not imported here. Split the file, or load one that large with psql’s copy command.`
    )
  const writable = new Set(
    t.columns.filter((c) => c.column?.can_insert && !c.computed && !c.system).map((c) => c.name)
  )
  const fields = (parsed.meta.fields ?? []).map((name) => ({
    name,
    column: writable.has(name) ? (t.columns.find((c) => c.name === name) ?? null) : null,
  }))
  if (parsed.data.length && !fields.some((field) => field.column))
    throw new Error('The CSV has no writable columns for this table.')
  const rows = parsed.data.map((record) => {
    const values: Record<string, string> = {}
    for (const field of fields)
      if (field.column && record[field.name] !== undefined && record[field.name] !== '')
        values[field.name] = record[field.name]!
    return values
  })
  return {
    fields,
    rows,
    statements: rows.map((values) => insertStatement(t.schema, t.table, values)),
    skipped: fields.filter((f) => !f.column).map((f) => f.name),
  }
}

/** A CSV file as INSERTs, one for each row, and the columns of it that are not written. */
export function importCsv(t: Table, text: string): { statements: Statement[]; skipped: string[] } {
  const { statements, skipped } = readCsv(t, text)
  return { statements, skipped }
}

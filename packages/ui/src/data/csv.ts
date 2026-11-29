import { type ColumnInfo, parseCsv, systemColumns, toCsv } from '@platform/core'

/**
 * CSV in and out, in the platform's own voice: a column is quoted where it holds a comma,
 * a quote or a line break (RFC 4180), and a value that is not text is written as JSON.
 */

/** The rows of a CSV file, matched to the columns of the table they are for. */
export interface Plan {
  /** The header of the file, as it was written. */
  header: string[]
  /** The column of the table each column of the file is for, where one is named so. */
  columns: (ColumnInfo | null)[]
  /** The rows of the file, as the values the table would take. */
  rows: Record<string, unknown>[]
}

/**
 * The most rows a file may hold. Past it, psql's `\copy` is the way: it is the tool for
 * a whole table, and the page is not.
 */
export const limit = 1000

/** The columns of a table that a file may fill: the ones the reader may write. */
export const writable = (columns: ColumnInfo[]) =>
  columns.filter(
    (column) => column.can_insert && !column.generated && !systemColumns.includes(column.name)
  )

/**
 * The rows of a CSV file, matched to the columns of the table by their names. A column of
 * the file that names no column the reader may write is left out, and an empty cell is
 * left out too: the column's DEFAULT applies, as PostgreSQL has it.
 */
export const planImport = (columns: ColumnInfo[], text: string): Plan => {
  const parsed = parseCsv(text)
  const header = parsed[0] ?? []
  const may = writable(columns)
  const matched = header.map(
    (name) => may.find((column) => column.name === name.trim().toLowerCase()) ?? null
  )
  const values = parsed.slice(1).map((row) => {
    const out: Record<string, unknown> = {}
    matched.forEach((column, at) => {
      if (!column) return
      const cell = row[at]
      if (cell === undefined || cell === '') return
      out[column.name] = cell
    })
    return out
  })
  return { header, columns: matched, rows: values }
}

/** The rows as a CSV file: the header first, and every row under it. */
export const csvOf = (header: readonly string[], rows: readonly Record<string, unknown>[]) =>
  toCsv(header, rows)

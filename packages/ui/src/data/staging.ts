import {
  type ColumnInfo,
  type Db,
  deleteStatement,
  systemColumns,
  transaction,
  updateStatement,
} from '@platform/core'

/** A row of a table, as the grid holds it while it is being read. */
export interface Row {
  id: string
  version: number | string
  [column: string]: unknown
  /** The staged values of this row, when it has any: what marks a cell as changed. */
  __staged?: Readonly<Record<string, unknown>>
}

/** What PostgreSQL lets this person do with a column, as the catalog answers it. */
export type Kind = 'editable' | 'read-only' | 'write-only' | 'withheld'
export const kindOf = (column: ColumnInfo): Kind =>
  !column.can_select
    ? column.can_update
      ? 'write-only'
      : 'withheld'
    : column.can_update && !systemColumns.includes(column.name) && !column.generated
      ? 'editable'
      : 'read-only'

/** A value as the grid writes it: PostgreSQL's own text, and nothing for NULL. */
export const text = (value: unknown): string | null =>
  value === null || value === undefined
    ? null
    : typeof value === 'object'
      ? JSON.stringify(value)
      : String(value)

/** What was typed, as the value to write: an empty entry is NULL unless the column is text and not null. */
export const parse = (column: ColumnInfo, typed: unknown): unknown =>
  typed === '' && !(/^(text|character)/.test(column.type) && column.required) ? null : typed

/** The edits not yet written: per row, the version the reader saw and the columns they changed. */
export type Staged = ReadonlyMap<
  string,
  { version: Row['version']; values: Readonly<Record<string, unknown>> }
>

/** The rows chosen to be taken away, and the version the reader saw of each. */
export type Removed = ReadonlyMap<string, Row['version']>

/** The links a row is to have, and the rows they are of: per row, per column. */
export type Linked = ReadonlyMap<string, ReadonlyMap<string, string[]>>

/**
 * One version-guarded DELETE for every row chosen: what is shown is what runs, and a row
 * that is gone, or held by a policy, refuses the whole of it.
 */
export const removals = (schema: string, table: string, removed: Removed) =>
  [...removed].map(([id, version]) => ({
    ...deleteStatement(schema, table, id, version),
    expect: 1,
  }))

export interface Edit {
  /** The row as it was read. */
  row: Row
  column: string
  value: unknown
}

/** The edits, as they are made: a cell that is put back as it was is no longer staged. */
export function stage(staged: Staged, edits: Edit[]): Staged {
  const next = new Map(staged)
  for (const { row, column, value } of edits) {
    const values = { ...next.get(row.id)?.values }
    if (column in row && text(row[column]) === text(value)) delete values[column]
    else values[column] = value
    if (Object.keys(values).length) next.set(row.id, { version: row.version, values })
    else next.delete(row.id)
  }
  return next
}

/**
 * The change staged for a cell is forgotten: the cell is as it was read, and the row
 * holds no statement for it.
 */
export function unstage(staged: Staged, rowId: string, column: string): Staged {
  const row = staged.get(rowId)
  if (!row) return staged
  const values = { ...row.values }
  delete values[column]
  const next = new Map(staged)
  if (Object.keys(values).length) next.set(rowId, { ...row, values })
  else next.delete(rowId)
  return next
}

/**
 * The rows as read, under what is staged over them. The rows of the cells that are
 * changed carry what is staged; the links that are chosen are marked, and their names are
 * left as they are read.
 */
export const overlay = (rows: Row[], staged: Staged, linked?: Linked): Row[] =>
  staged.size || linked?.size
    ? rows.map((row) => {
        const held = staged.get(row.id)
        const links = linked?.get(row.id)
        const names = new Set([...Object.keys(held?.values ?? {}), ...(links?.keys() ?? [])])
        if (!names.size) return row
        const values = held?.values ?? {}
        const marked = Object.fromEntries(
          [...names].map((name) => [
            name,
            // A link that is staged holds the rows it is to be linked to: the cell offers
            // them again, and the difference from what the reader saw is what is written.
            links?.has(name) ? (links.get(name) ?? []) : (values[name] ?? row[name]),
          ])
        )
        return { ...row, ...values, __staged: marked }
      })
    : rows

/**
 * One version-guarded UPDATE per changed row: the changed columns only, and no RETURNING.
 * The statement holds its values as placeholders, and the values are listed under it: what
 * is shown is what runs.
 */
export const statements = (
  schema: string,
  table: string,
  staged: Staged
): { sql: string; parameters: readonly unknown[] }[] =>
  [...staged].map(([rowId, { version, values }]) => {
    const statement = updateStatement(schema, table, rowId, values, version)
    return { sql: statement.sql, parameters: statement.parameters }
  })

/**
 * The change a cell makes: the row as it was read, and the value as it was typed. What
 * PostgreSQL would take is what was typed: an empty entry is nothing, not an empty word.
 */
export const changed = (
  rows: Record<string, unknown>[],
  columns: ColumnInfo[],
  staged: Staged,
  row: Record<string, unknown>,
  column: string,
  typed: unknown
): Staged => {
  const was = rows.find((one) => one.id === row.id) ?? row
  const said = columns.find((one) => one.name === column)
  return stage(staged, [{ row: was as never, column, value: said ? parse(said, typed) : typed }])
}

export class Stale extends Error {}

/** All of them or none: a row that is no longer the one that was read undoes the rest. */
export const runAll = async (db: Db, texts: string[]) => {
  await transaction(db, async () => {
    for (const text of texts) {
      const result = await db.query(text)
      if (!result.rowCount) throw new Stale(text)
    }
  })
}

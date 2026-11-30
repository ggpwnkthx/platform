import { type RelationPath, linkStatements } from '@platform/core'
import { useState } from 'react'
import { useMade } from './made.ts'
import { run } from './run.ts'
import { session } from '../session/session.ts'
import type { ColumnInfo } from '@platform/core'
import {
  type Edit,
  type Linked,
  type Removed,
  type Staged,
  changed,
  parse,
  removals,
  stage,
  statements,
  unstage,
} from './staging.ts'

/**
 * The links of the table: where a link is written, and what each row is linked to now.
 */
export interface Links {
  /** The link columns of the table, by name. */
  paths: Record<string, RelationPath>
  /** The rows each row is linked to, by row and by column. */
  current: Record<string, Record<string, string[]>>
}

/**
 * The statements that write the links of the rows: what is added to a join table, and
 * what is taken away from it. The difference from what the reader saw is what is shown,
 * and what is shown is what runs.
 */
export const linkChanges = (
  paths: Record<string, RelationPath>,
  current: Record<string, Record<string, string[]>>,
  linked: Linked
) => {
  const out: { sql: string; parameters: readonly unknown[] }[] = []
  for (const [rowId, forRow] of linked) {
    for (const [column, wanted] of forRow) {
      const path = paths[column]
      if (!path) continue
      const held = current[rowId]?.[column] ?? []
      out.push(
        ...linkStatements(
          path,
          rowId,
          wanted.filter((one) => !held.includes(one)),
          held.filter((one) => !wanted.includes(one))
        )
      )
    }
  }
  return out
}

/**
 * The changes that are staged and not written: the cells that were edited, the links that
 * were chosen, the rows that were chosen to be taken away, and the statements that would
 * write them. Nothing is written until the statements are shown and run.
 */
export function useStaged(schema: string, table: string) {
  const [staged, setStaged] = useState<Staged>(new Map())
  const [removed, setRemoved] = useState<Removed>(new Map())
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set())
  const [linked, setLinked] = useState<Linked>(new Map())
  /** The rows that are made in the grid: a new row, and the values it holds. */
  const made = useMade({ schema, table })
  /** The statements that would run: the edits, the taking away, and the rows made. */
  const changes = [
    ...statements(schema, table, staged),
    ...removals(schema, table, removed),
    ...made.statements,
  ]
  /** Everything is forgotten: nothing is staged, and nothing is chosen. */
  const clear = () => {
    setStaged(new Map())
    setRemoved(new Map())
    setChosen(new Set())
    setLinked(new Map())
    made.forget()
  }
  /** The staged changes are run as the reader, and the catalog is read again. */
  const [error, setError] = useState<unknown>(null)
  const runIt = (all: { sql: string; parameters: readonly unknown[] }[] = changes) => {
    setError(null)
    void run(all)
      .then(() => {
        clear()
        void session.refresh()
      })
      .catch((why: unknown) => setError(why))
  }
  /** A cell is edited: the change is measured against the row as it was read. */
  const edit = (
    rows: Record<string, unknown>[],
    columns: ColumnInfo[],
    row: Record<string, unknown>,
    column: string,
    typed: unknown
  ) => setStaged(changed(rows, columns, staged, row, column, typed))
  /**
   * A range of cells is pasted: each is a change to a cell, measured against the row as
   * it was read, and staged as any other edit. A cell that holds the value already is
   * not changed at all.
   */
  const paste = (
    columns: ColumnInfo[],
    cells: { row: Record<string, unknown>; column: string; text: string }[]
  ) => {
    const edits: Edit[] = []
    for (const cell of cells) {
      const column = columns.find((one) => one.name === cell.column)
      if (!column) continue
      edits.push({
        row: cell.row as never,
        column: cell.column,
        value: column ? parse(column, cell.text) : cell.text,
      })
    }
    if (edits.length) setStaged(stage(staged, edits))
  }
  /**
   * The chosen rows are changed together: the same value on each of them. A row that
   * already holds the value is not changed, and holds no statement.
   */
  const editTogether = (
    rows: Record<string, unknown>[],
    columns: { name: string; column?: ColumnInfo | null }[],
    values: Record<string, unknown>,
    chosen: ReadonlySet<string>
  ) => {
    let next = staged
    for (const row of rows) {
      const id = String(row.id ?? '')
      if (!chosen.has(id)) continue
      const edits: Edit[] = []
      for (const [name, typed] of Object.entries(values)) {
        const column = columns.find((one) => one.name === name)
        if (!column) continue
        edits.push({
          row: row as never,
          column: name,
          value: column.column ? parse(column.column, typed) : typed,
        })
      }
      next = stage(next, edits)
    }
    setStaged(next)
  }
  /** A cell of a new row is written: the row is made of what it holds. */
  const insert = (key: string, column: string, value: unknown) => made.write(key, column, value)
  /** The change staged for a cell is forgotten: the cell is as it was read. */
  const undo = (rowId: string, column: string) => setStaged(unstage(staged, rowId, column))
  /** The links of a row are chosen: the rows it is linked to, and the ones it is not. */
  const link = (rowId: string, column: string, ids: string[]) => {
    const next = new Map(linked)
    const forRow = new Map(next.get(rowId) ?? [])
    forRow.set(column, ids)
    next.set(rowId, forRow)
    setLinked(next)
  }
  /**
   * The rows chosen are taken away, each under the version the reader saw: the statements
   * are shown, and nothing is written until they are run.
   */
  const take = (rows: Record<string, unknown>[]) => {
    const next = new Map(removed)
    for (const id of chosen) {
      const row = rows.find((one) => String(one.id ?? '') === id)
      if (row) next.set(id, row.version as number)
    }
    setRemoved(next)
    setChosen(new Set())
  }
  return {
    staged,
    setStaged,
    removed,
    chosen,
    setChosen,
    linked,
    made,
    changes,
    runIt,
    edit,
    insert,
    paste,
    undo,
    editTogether,
    link,
    take,
    clear,
    error,
  }
}

import { useState } from 'react'
import { run } from './run.ts'
import { session } from '../session/session.ts'
import type { ColumnInfo } from '@platform/core'
import { type Removed, type Staged, changed, removals, statements } from './staging.ts'

/**
 * The changes that are staged and not written: the cells that were edited, the rows that
 * were chosen to be taken away, and the statements that would write them. Nothing is
 * written until the statements are shown and run.
 */
export function useStaged(schema: string, table: string) {
  const [staged, setStaged] = useState<Staged>(new Map())
  const [removed, setRemoved] = useState<Removed>(new Map())
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set())
  /** The statements that would run: the edits, and the taking away of the rows chosen. */
  const changes = [...statements(schema, table, staged), ...removals(schema, table, removed)]
  /** Everything is forgotten: nothing is staged, and nothing is chosen. */
  const clear = () => {
    setStaged(new Map())
    setRemoved(new Map())
    setChosen(new Set())
  }
  /** The staged changes are run as the reader, and the catalog is read again. */
  const [error, setError] = useState<unknown>(null)
  const runIt = () => {
    setError(null)
    void run(changes)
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
  return { staged, setStaged, removed, chosen, setChosen, changes, runIt, edit, take, clear, error }
}

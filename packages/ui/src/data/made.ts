import { insertStatement } from '@platform/core'
import { useRef, useState } from 'react'

/**
 * The rows that are made in the grid: the first line of it is where the reader writes a
 * new row, and what they write is staged as an INSERT, shown before it runs like any
 * other change.
 */
export function useMade(props: { schema: string; table: string }) {
  const [rows, setRows] = useState<Map<string, Record<string, unknown>>>(new Map())
  const at = useRef(0)
  /** The statements that would run: the INSERT of each row made. */
  const statements = [...rows].map(([, values]) =>
    insertStatement(props.schema, props.table, values)
  )
  /** The row that is being made: it is the first line of the grid. */
  const key = [...rows.keys()][0] ?? null
  /** A new row is made: there is one at a time. */
  const newRow = () => {
    if (rows.size) return
    setRows(new Map([[`made-${++at.current}`, {}]]))
  }
  /** A cell of a new row is written: the row is made of what it holds. */
  const write = (name: string, column: string, value: unknown) => {
    const next = new Map(rows)
    const values = { ...(next.get(name) ?? {}) }
    if (value === undefined) delete values[column]
    else values[column] = value
    if (Object.keys(values).length) next.set(name, values)
    else next.delete(name)
    setRows(next)
  }
  /** The row made is taken away: it is not made. */
  const forget = () => setRows(new Map())
  return { rows, key, statements, newRow, write, forget }
}

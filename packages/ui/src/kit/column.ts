import type { ReactNode } from 'react'

/**
 * The table of anything: a grid of rows and columns, drawn by the library and held by us.
 * The columns say what a cell says; the grid says nothing of its own.
 */
export interface Column<Row> {
  key: string
  name: string
  width?: number
  cell(row: Row): ReactNode
  /** The column's own text, for a card that names itself by it. */
  text?(row: Row): string
  /** Whether the cell may be edited: what PostgreSQL lets this person do with the column. */
  editable?: boolean
  /** Whether the column may be read and not written: the cell carries a lock. */
  locked?: boolean
  /**
   * How the cell is edited, when the column has an editor of its own: the value of a
   * link is a set of rows, and not a word.
   */
  edit?(props: {
    row: Record<string, unknown>
    value: unknown
    set(value: unknown): void
    close(): void
  }): ReactNode
  /** Whether the reader pinned the column: it stays at the left, whatever is scrolled. */
  pinned?: boolean
  /**
   * What the column's own menu may do: hide it, pin it, or sort by it. The menu is in
   * the column's head, where the reader looks for it.
   */
  menu?: { said: string; onClick(): void }[]
}

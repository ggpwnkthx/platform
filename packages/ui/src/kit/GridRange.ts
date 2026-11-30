/** @jsxImportSource react */
import type { DataGridHandle } from 'react-data-grid'
import type { RefObject } from 'react'
import type { Column } from './column.ts'
import { useRange } from './Range.tsx'

/**
 * The range of a grid: the rectangle of cells, and what it reads and writes. The grid
 * holds none of it, and the kit draws it.
 */
export function useGridRange<Row, Grid>(props: {
  /** The grid, so that a head moved by the keys may be scrolled to. */
  grid: RefObject<DataGridHandle | null>
  /** Whether a range may be chosen at all. */
  enabled: boolean
  /** The rows as the grid shows them. */
  rows: Row[]
  /** The row each slot holds, by the slot's own number. */
  held: number[]
  /** The columns of the data. */
  columns: Column<Row>[]
  /** The first column that holds a row's own. */
  first: number
  /** How many rows the grid shows. */
  count: number
  /** The pasted values: a change to a cell, staged as any other edit. */
  write(cells: { row: Row; column: string; text: string }[]): void
}) {
  return useRange<Grid>({
    grid: props.grid,
    enabled: props.enabled,
    rowCount: props.count,
    first: props.first,
    last: props.first + props.columns.length - 1,
    read: (rowIdx, idx) => {
      const row = props.rows[props.held[rowIdx] ?? -1]
      const column = props.columns[idx - props.first]
      if (!row || !column) return ''
      return column.text?.(row) ?? ''
    },
    write: (cells) =>
      props.write(
        cells.flatMap((cell) => {
          const row = props.rows[props.held[cell.rowIdx] ?? -1]
          const column = props.columns[cell.idx - props.first]
          // A column the reader may not write is not written: the paste does not reach
          // past what PostgreSQL lets this person do.
          if (!row || !column?.editable) return []
          return [{ row, column: column.key, text: cell.text }]
        })
      ),
  })
}

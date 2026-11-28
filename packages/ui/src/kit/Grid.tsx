/** @jsxImportSource react */
import { type Column as GridColumn, DataGrid } from 'react-data-grid'
import type { ReactNode } from 'react'
import 'react-data-grid/lib/styles.css'

/**
 * The table of anything: a grid of rows and columns, drawn by the library and held by us.
 * The columns say what a cell says; the grid says nothing of its own.
 */
export interface Column<Row> {
  key: string
  name: string
  width?: number
  cell(row: Row): ReactNode
}

export function Grid<Row>(props: {
  columns: Column<Row>[]
  rows: Row[]
  getKey(row: Row): string
  onOpen?(row: Row): void
  selected?: ReadonlySet<string>
}) {
  const columns: GridColumn<Row>[] = props.columns.map((column) => ({
    key: column.key,
    name: column.name,
    width: column.width,
    resizable: false,
    renderCell: ({ row }) => column.cell(row),
  }))
  return (
    <div className="kit-grid">
      <DataGrid
        columns={columns}
        rows={props.rows}
        getRowKey={props.getKey}
        rowHeight={40}
        headerRowHeight={40}
        selectedRows={props.selected}
        onCellClick={({ row }) => props.onOpen?.(row)}
        className="rdg"
      />
    </div>
  )
}

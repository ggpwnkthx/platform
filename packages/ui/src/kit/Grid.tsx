/** @jsxImportSource react */
import {
  type CalculatedColumn,
  type Column as GridColumn,
  type ColumnWidths,
  DataGrid,
  type RenderEditCellContentProps,
  type RowsChangeData,
} from 'react-data-grid'
import { type ReactNode, useEffect, useRef } from 'react'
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
  /** Whether the cell may be edited: what PostgreSQL lets this person do with the column. */
  editable?: boolean
  /** What a cell of a row that is read-only, or not readable at all, says. */
  masked?(row: Row): ReactNode
}

export function Grid<Row>(props: {
  columns: Column<Row>[]
  rows: Row[]
  getKey(row: Row): string
  onOpen?(row: Row): void
  /** A cell is edited: the change is staged, and nothing is written. */
  onEdit?(row: Row, column: string, value: unknown): void
  /** The columns' widths, as the reader has dragged them. */
  widths?: ColumnWidths
  onWidths?(widths: ColumnWidths): void
  /** The reader has dragged a column to another place. */
  onReorder?(source: string, target: string): void
  /** The row's number, in the gutter at its left. */
  gutter?: boolean
  rowHeight?: number
}) {
  const columns: GridColumn<Row>[] = props.columns.map((column) => ({
    key: column.key,
    name: column.name,
    width: column.width,
    resizable: true,
    sortable: false,
    editable: !!column.editable,
    renderCell: ({ row }) => column.cell(row),
    renderEditCellContent: column.editable
      ? ({ row, column: key, onRowChange, onClose }: RenderEditCellContentProps<Row>) => (
          <Editor
            label={String(key.name)}
            value={(row as Record<string, unknown>)[key.key]}
            onChange={(value) => onRowChange({ ...row, [key.key]: value } as Row, false)}
            onClose={onClose}
          />
        )
      : undefined,
  }))
  return (
    <div className="kit-grid">
      <DataGrid
        columns={columns}
        rows={props.rows}
        getRowKey={props.getKey}
        rowHeight={props.rowHeight ?? 40}
        headerRowHeight={props.rowHeight ?? 40}
        columnWidths={props.widths}
        onColumnWidthsChange={(widths) => props.onWidths?.(widths)}
        onColumnResize={(column: CalculatedColumn<Row>, width: number) => {
          const widths = new Map(props.widths ?? [])
          widths.set(column.key, { type: 'resized', width })
          props.onWidths?.(widths)
        }}
        onColumnsReorder={(source, target) => props.onReorder?.(source, target)}
        onCellClick={({ row }) => props.onOpen?.(row)}
        onRowsChange={(rows: Row[], data: RowsChangeData<Row>) => {
          const column = data.column.key
          for (const index of data.indexes) {
            const row = rows[index]
            if (row) props.onEdit?.(row, column, (row as Record<string, unknown>)[column])
          }
        }}
        className="rdg"
      />
    </div>
  )
}

/** The one editor: the value as PostgreSQL's own text, and what was typed. */
function Editor(props: {
  label: string
  value: unknown
  onChange(value: unknown): void
  onClose(commitChanges?: boolean, shouldFocus?: boolean): void
}) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    ref.current?.focus()
    ref.current?.select()
  }, [])
  return (
    <input
      ref={ref}
      className="kit-cell-editor"
      aria-label={props.label}
      value={props.value === null || props.value === undefined ? '' : String(props.value)}
      onChange={(event) => props.onChange(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') props.onClose(true, false)
        if (event.key === 'Escape') props.onClose(false, false)
      }}
    />
  )
}

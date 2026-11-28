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
  /**
   * The row's number, in the gutter at its left. The gutter is the row's handle: it is
   * frozen, and the button in it opens the row.
   */
  gutter?: boolean
  rowHeight?: number
}) {
  const gutter: GridColumn<Row> = {
    key: '#',
    name: '#',
    width: 56,
    frozen: true,
    resizable: false,
    renderCell: ({ row, rowIdx }) => (
      <button
        type="button"
        className="kit-gutter"
        aria-label="Open the row"
        tabIndex={-1}
        onClick={() => props.onOpen?.(row)}
      >
        {rowIdx + 1}
      </button>
    ),
  }
  const columns: GridColumn<Row>[] = props.columns.map((column) => ({
    key: column.key,
    name: column.name,
    width: column.width,
    resizable: true,
    sortable: false,
    editable: !!column.editable,
    // The row is read again while the cell is edited: the edit is kept, not thrown away.
    editorOptions: { closeOnExternalRowChange: false },
    renderCell: ({ row }) => column.cell(row),
    renderEditCell: column.editable ? Editor : undefined,
  }))
  return (
    <div className="kit-grid">
      <DataGrid
        columns={props.gutter ? [gutter, ...columns] : columns}
        rows={props.rows}
        getRowKey={props.getKey}
        rowHeight={props.rowHeight ?? 40}
        headerRowHeight={props.rowHeight ?? 40}
        defaultColumnOptions={{ resizable: true, sortable: true, draggable: true }}
        aria-label="Rows"
        columnWidths={props.widths}
        onColumnWidthsChange={(widths) => props.onWidths?.(widths)}
        onColumnResize={(column: CalculatedColumn<Row>, width: number) => {
          const widths = new Map(props.widths ?? [])
          widths.set(column.key, { type: 'resized', width })
          props.onWidths?.(widths)
        }}
        onColumnsReorder={(source, target) => props.onReorder?.(source, target)}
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
function Editor<Row>({ row, column, onRowChange, onClose }: RenderEditCellContentProps<Row>) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    ref.current?.focus()
    ref.current?.select()
  }, [])
  const held = (row as Record<string, unknown>)[column.key]
  return (
    <input
      ref={ref}
      className="kit-cell-editor"
      aria-label={String(column.key)}
      value={held === null || held === undefined ? '' : String(held)}
      onChange={(event) => onRowChange({ ...row, [column.key]: event.target.value } as Row, false)}
      onBlur={() => onClose(true, false)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          onClose(true, false)
        }
        if (event.key === 'Escape') {
          event.preventDefault()
          onClose(false, false)
        }
      }}
    />
  )
}

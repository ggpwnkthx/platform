/** @jsxImportSource react */
import type { ColSpanArgs, Column as GridColumn } from 'react-data-grid'
import { Button } from './controls.tsx'
import { Editor } from './Editor.tsx'
import { GroupHead } from './GroupHead.tsx'
import { Gutter } from './Gutter.tsx'
import { Head } from './Head.tsx'
import { Locked } from './icons.tsx'
import { pickerColumn } from './Picker.tsx'
import type { Column } from './column.ts'
import type { Group, Slot } from './slot.ts'

/**
 * The columns of the grid: the gutter that holds the row's number, the picker that
 * chooses it, and the columns of the data itself. The head of a group is drawn in the
 * first column that holds a row's own: the gutter and the picker are not a row's own.
 */
export function gridColumns<Row>(props: {
  columns: Column<Row>[]
  /** The rows as the grid shows them. */
  rows: Slot<Row>[]
  /** The first column that holds a row's own. */
  first: number
  gutter?: boolean
  getKey(row: Row): string
  onOpen?(row: Row): void
  onGroup?(group: Group): void
  openGroup?: string | null
  selected?: ReadonlySet<string>
  onSelect?(ids: ReadonlySet<string>): void
  /** A new row is made in the line at the end of the grid. */
  onNew?(): void
}): GridColumn<Slot<Row>>[] {
  const picker = pickerColumn<Row>({
    rows: props.rows,
    keyOf: props.getKey,
    selected: props.selected,
    onSelect: props.onSelect,
  })
  // The gutter: the row's number, at the left of the grid.
  const gutter: GridColumn<Slot<Row>> = {
    key: '#',
    name: '#',
    width: 56,
    frozen: true,
    resizable: false,
    renderCell: ({ row, rowIdx }) =>
      'group' in row || 'new' in row || row.fresh ? null : (
        <Gutter at={props.rows[rowIdx]?.at ?? 0} onOpen={() => props.onOpen?.(row.row)} />
      ),
  }
  const columns: GridColumn<Slot<Row>>[] = props.columns.map((column, index) => ({
    key: column.key,
    name: column.name,
    width: column.width,
    frozen: column.pinned ? ('start' as const) : (false as const),
    resizable: true,
    sortable: false,
    editable: !!column.editable,
    // The row is read again while the cell is edited: the edit is kept, not thrown away.
    editorOptions: { closeOnExternalRowChange: false },
    // The head of a group says what it is, and holds the width of the row beneath it.
    colSpan: (args: ColSpanArgs<Slot<Row>, unknown>) =>
      index === props.first && args.type === 'ROW' && 'group' in args.row
        ? props.columns.length
        : undefined,
    // A cell that is changed and not written is marked: the reader sees what is held.
    cellClass: (slot) => {
      const row = (slot as { row?: Record<string, unknown> }).row
      const staged = row?.__staged as Record<string, unknown> | undefined
      return staged && column.key in staged ? 'kit-cell--staged' : undefined
    },
    renderCell: ({ row }) => {
      // The line of a new row: the reader makes one there.
      if ('new' in row)
        return index === props.first ? (
          <Button kind="ghost" onClick={() => props.onNew?.()}>
            New row
          </Button>
        ) : null
      if (!('group' in row))
        return (
          <>
            {column.cell(row.row)}
            {column.locked ? <Locked /> : null}
          </>
        )
      if (index !== props.first) return null
      return (
        <GroupHead
          name={row.group.key}
          count={row.group.count}
          open={row.group.key === props.openGroup}
          onOpen={() => props.onGroup?.(row.group)}
        />
      )
    },
    renderHeaderCell: column.menu?.length ? () => <Head column={column} /> : undefined,
    renderEditCell: column.editable
      ? (args) => {
          if ('group' in args.row || 'new' in args.row) return null
          const slot = args.row
          const close = () => args.onClose(true, false)
          if (!column.edit)
            return (
              <Editor
                row={slot.row}
                column={args.column}
                onChange={(row) => args.onRowChange({ ...slot, row }, false)}
                onClose={args.onClose}
              />
            )
          return column.edit({
            row: slot.row as Record<string, unknown>,
            value: (slot.row as Record<string, unknown>)[column.key],
            // The value is committed as soon as it is set: the change is staged, and the
            // cell is closed.
            set: (value: unknown) =>
              args.onRowChange({ ...slot, row: { ...slot.row, [column.key]: value } }, true),
            close,
          })
        }
      : undefined,
  }))
  return [...(props.gutter ? [gutter] : []), ...(props.onSelect ? [picker] : []), ...columns]
}

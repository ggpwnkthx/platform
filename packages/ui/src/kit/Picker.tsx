/** @jsxImportSource react */
import type { Column as GridColumn } from 'react-data-grid'
import { Box } from './controls.tsx'
import type { Slot } from './slot.ts'

/**
 * The picker: the column that chooses rows. It stands at the left of the grid, and it
 * chooses the rows of the page, and not the head of a group.
 */
export function pickerColumn<Row>(props: {
  /** The rows as the grid holds them. */
  rows: Slot<Row>[]
  /** The key of a row: what tells one from another. */
  keyOf(row: Row): string
  /** The rows that are chosen. */
  selected?: ReadonlySet<string>
  onSelect?(ids: ReadonlySet<string>): void
}): GridColumn<Slot<Row>> {
  const keys = props.rows.flatMap((slot) =>
    'group' in slot || 'new' in slot ? [] : [props.keyOf(slot.row)]
  )
  return {
    key: '#pick',
    name: '',
    width: 40,
    frozen: true,
    resizable: false,
    renderCell: ({ row }) => {
      if ('group' in row || 'new' in row) return null
      const key = props.keyOf(row.row)
      return (
        <Box
          label={`Choose the row ${key}`}
          checked={props.selected?.has(key) ?? false}
          onChange={(checked) => {
            const next = new Set(props.selected ?? [])
            if (checked) next.add(key)
            else next.delete(key)
            props.onSelect?.(next)
          }}
        />
      )
    },
    renderHeaderCell: () => (
      <Box
        label="Choose every row"
        checked={keys.length > 0 && keys.every((key) => props.selected?.has(key))}
        onChange={(checked) => props.onSelect?.(checked ? new Set(keys) : new Set())}
      />
    ),
  }
}

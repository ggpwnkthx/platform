import { Button } from '../kit/controls.tsx'
import { Menu } from '../kit/menu.tsx'
import type { View } from '../data/view.ts'

/**
 * What the reader may do to the list itself: save it, group it, and choose which of its
 * columns are in view. Each of them is said in the address, never saved by itself.
 */
export function ListActions(props: {
  view: View
  /** The kind of view the rows are shown in. */
  kind: string
  /** The columns the reader may read: only those may be grouped by. */
  groupable: string[]
  onSave(): void
  onChange(change: Partial<View>): void
  onKind(kind: string): void
  /** The rows are saved as a file, or rows are added from one. */
  onExport?(): void
  onImport?(): void
  /** A new row is written: the page of the form of one. */
  onAdd?(): void
}) {
  const { view } = props
  const hidden = view.columns.filter((one) => one.hidden).length
  return (
    <>
      <Button onClick={props.onSave}>Save this layout</Button>
      {props.onExport ? <Button onClick={props.onExport}>Save as CSV</Button> : null}
      {props.onImport ? <Button onClick={props.onImport}>Rows from a CSV file</Button> : null}
      {props.onAdd ? <Button onClick={props.onAdd}>Add a row</Button> : null}
      <Menu
        label={`As ${props.kind}`}
        items={['grid', 'gallery', 'kanban', 'form'].map((one) => ({
          said: one,
          onClick: () => props.onKind(one),
        }))}
      />
      <Menu
        label={view.groupBy ? `Grouped by ${view.groupBy}` : 'Group by'}
        items={view.columns
          .filter((one) => props.groupable.includes(one.name))
          .map((one) => ({
            said: one.name,
            onClick: () => props.onChange({ groupBy: view.groupBy === one.name ? null : one.name }),
          }))}
      />
      <Menu
        label={`Columns ${view.columns.length - hidden}/${view.columns.length}`}
        items={view.columns.flatMap((one) => [
          {
            said: one.hidden ? `Show ${one.name}` : `Hide ${one.name}`,
            onClick: () =>
              props.onChange({
                columns: view.columns.map((column) =>
                  column.name === one.name ? { ...column, hidden: !column.hidden } : column
                ),
              }),
          },
          {
            said: one.pinned ? `Unpin ${one.name}` : `Pin ${one.name}`,
            onClick: () =>
              props.onChange({
                columns: view.columns.map((column) =>
                  column.name === one.name ? { ...column, pinned: !column.pinned } : column
                ),
              }),
          },
        ])}
      />
    </>
  )
}

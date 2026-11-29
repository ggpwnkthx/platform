import { Button } from '../kit/controls.tsx'
import { Menu } from '../kit/menu.tsx'
import type { View } from '../data/view.ts'

/**
 * What the reader may do to the list itself: save it, group it, and choose which of its
 * columns are in view. Each of them is said in the address, never saved by itself.
 */
export function ListActions(props: {
  /** The kind of view the rows are shown in. */
  kind: string
  onSave(): void
  onChange(change: Partial<View>): void
  onKind(kind: string): void
  /** The rows are saved as a file, or rows are added from one. */
  onExport?(): void
  onImport?(): void
  /** A new row is written: the page of the form of one. */
  onAdd?(): void
}) {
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
    </>
  )
}

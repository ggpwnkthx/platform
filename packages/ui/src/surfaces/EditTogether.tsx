import { fieldOf } from '../columns/field.tsx'
import type { Column } from '../columns/types.ts'
import { useStore } from '../kit/store.ts'
import { Button } from '../kit/controls.tsx'
import { Drawer } from '../kit/dialog.tsx'
import { Actions } from '../kit/Page.tsx'
import { Inputs } from '../kit/text.tsx'

/**
 * The chosen rows are changed together: one form, one value, and every chosen row that
 * does not hold it yet is changed. The change is staged, like any other change in the
 * list, and the statements are shown in the bar under the grid before they run.
 */
export function EditTogether(props: {
  open: boolean
  /** How many rows are chosen: the form says so. */
  count: number
  /** The columns that may be written, as the catalog holds them. */
  columns: Column[]
  onClose(): void
  onChange(values: Record<string, unknown>): void
}) {
  const store = useStore<Record<string, unknown>>({})
  const fields = props.columns.filter((column) => !column.system && !column.computed)
  return (
    <Drawer
      title={`Change the ${props.count} chosen rows`}
      open={props.open}
      onClose={props.onClose}
    >
      <Inputs
        fields={fields.map((column) => ({
          key: column.name,
          input: fieldOf({
            column,
            value: store.values[column.name] ?? null,
            set: (value) => store.set(column.name, value),
          }),
        }))}
      />
      <Actions>
        <Button onClick={props.onClose}>Cancel</Button>
        <Button
          kind="primary"
          onClick={() => {
            props.onChange(store.values)
            props.onClose()
          }}
        >
          Change them
        </Button>
      </Actions>
    </Drawer>
  )
}

import { deleteStatement } from '@platform/core'
import { Change } from '../kit/Change.tsx'
import { inputOf } from '../definitions/fields.tsx'

/**
 * The row taken away: the statement that takes it is shown before it runs, and the row
 * must go — a row that is gone, or held by a policy, is a refusal.
 */
export function RemoveRow(props: {
  schema: string
  table: string
  id: string
  version: number | string
  onClose(): void
  onRan(): void
}) {
  return (
    <Change
      title="The row"
      open
      danger
      label="Delete the row"
      onClose={props.onClose}
      fields={[]}
      input={inputOf}
      statements={() => [
        {
          ...deleteStatement(props.schema, props.table, props.id, props.version),
          expect: 1,
        },
      ]}
      onRan={props.onRan}
    />
  )
}

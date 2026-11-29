import { type LayoutRow, layoutRemoveStatement } from '@platform/core'
import { Change } from '../kit/Change.tsx'
import { inputOf } from '../definitions/fields.tsx'
import { session } from '../session/session.ts'

/**
 * Taking a saved layout away: it is a row of the platform's own table, and the statement
 * that takes it away is shown before it runs.
 */
export function RemoveLayout(props: { layout: LayoutRow; onClose(): void }) {
  const { layout } = props
  return (
    <Change
      title={`Remove “${layout.name}”`}
      open
      danger
      label="Remove"
      onClose={props.onClose}
      fields={[]}
      input={inputOf}
      statements={() => [layoutRemoveStatement(layout.id, layout.version)]}
      // The statement stays in view, so the reader sees what ran; the pane is read again.
      onRan={() => void session.refresh()}
    />
  )
}

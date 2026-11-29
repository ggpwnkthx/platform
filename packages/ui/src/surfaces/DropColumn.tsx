import { dropColumnStatement } from '@platform/core'
import { useState } from 'react'
import { run } from '../data/run.ts'
import { Button } from '../kit/controls.tsx'
import { Dialog } from '../kit/dialog.tsx'
import { Actions } from '../kit/Page.tsx'
import { Refusal } from '../kit/said.tsx'
import { Statement } from '../kit/Statement.tsx'
import { session } from '../session/session.ts'

/**
 * A column taken away: the statement that does it is shown first, and nothing is written
 * until it is run. What PostgreSQL says is said as it says it.
 */
export function DropColumn(props: {
  schema: string
  table: string
  column: string
  onClose(): void
}) {
  const [error, setError] = useState<unknown>(null)
  const [running, setRunning] = useState(false)
  const statement = dropColumnStatement(props.schema, props.table, props.column)
  return (
    <Dialog
      title={`The column ${props.column} is taken away`}
      open
      onClose={props.onClose}
      run="Drop the column"
      kind="danger"
      onRun={() => {
        setError(null)
        setRunning(true)
        void run([statement])
          .then(() => {
            setRunning(false)
            void session.refresh()
            props.onClose()
          })
          .catch((why: unknown) => {
            setRunning(false)
            setError(why)
          })
      }}
    >
      <Statement sql={[statement]} />
      {error ? <Refusal error={error} /> : null}
      <Actions>
        <Button onClick={props.onClose}>Keep the column</Button>
        {running ? (
          <Button kind="primary" disabled>
            Running…
          </Button>
        ) : null}
      </Actions>
    </Dialog>
  )
}

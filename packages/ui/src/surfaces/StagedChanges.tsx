import { Button } from '../kit/controls.tsx'
import { Actions } from '../kit/Page.tsx'
import { Statement } from '../kit/Statement.tsx'

/**
 * The changes that are staged, and the statement bar that shows them: what would be
 * written, with the values it holds, before anything is written.
 */
export function StagedChanges(props: {
  changes: { sql: string; parameters: readonly unknown[] }[]
  onDiscard(): void
  onRun(): void
}) {
  const { changes } = props
  return (
    <>
      {changes.length ? (
        <Statement
          sql={changes.map((one) => one.sql)}
          values={changes.map((one) => one.parameters)}
          caption="Runs as you, in one transaction"
        />
      ) : null}
      <Actions>
        {changes.length ? (
          <>
            <Button onClick={props.onDiscard}>Discard</Button>
            <Button kind="primary" onClick={props.onRun}>
              Run
            </Button>
          </>
        ) : null}
      </Actions>
    </>
  )
}

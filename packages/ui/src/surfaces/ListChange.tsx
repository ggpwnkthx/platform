import type { Held } from '../data/guard.ts'
import { Refusal } from '../kit/said.tsx'
import { StagedChanges } from './StagedChanges.tsx'
import { UnsavedChanges } from './UnsavedChanges.tsx'

/**
 * What is changed in the list, and what it would run: the statements, the button that
 * runs them, the refusal of PostgreSQL, and the guard that asks before the page is left.
 */
export function ListChange(props: {
  /** The statements that would run. */
  changes: { sql: string; parameters: readonly unknown[] }[]
  /** The change is forgotten: nothing is staged. */
  onDiscard(): void
  /** The statements are run, as the reader. */
  onRun(): void
  /** What PostgreSQL said, if it refused. */
  error: unknown
  /** How many changes are staged, and not written. */
  staged: number
  /** The guard that holds the page, and the way past it. */
  blocker: Held
}) {
  return (
    <>
      {props.error ? <Refusal error={props.error} /> : null}
      <StagedChanges changes={props.changes} onDiscard={props.onDiscard} onRun={props.onRun} />
      <UnsavedChanges staged={props.staged} said="changes" blocker={props.blocker} />
    </>
  )
}

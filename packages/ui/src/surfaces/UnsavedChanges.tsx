import type { Held } from '../data/guard.ts'
import { Dialog } from '../kit/dialog.tsx'
import { Note } from '../kit/text.tsx'

/**
 * The guard, drawn: while a change is staged and not written, leaving the page asks
 * first. Staying keeps the change; leaving loses it, and says so.
 */
export function UnsavedChanges(props: {
  /** How many changes are staged, and not written. */
  staged: number
  /** What they are: "cells", or "changes". */
  said?: string
  /** The guard that holds the page, and the way past it. */
  blocker: Held
}) {
  const { blocker } = props
  return (
    <Dialog
      title="Changes that are not written"
      open={blocker.status === 'blocked'}
      onClose={() => blocker.reset?.()}
      run="Leave and lose them"
      kind="danger"
      onRun={() => blocker.proceed?.()}
    >
      <Note>
        {props.staged} {props.said ?? 'changes'} are changed and not written. Leaving this page
        loses them.
      </Note>
    </Dialog>
  )
}

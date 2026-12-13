import { Group, Text } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { describe } from '@platform/core'
import { changed } from '../app/read.ts'
import { change, type Statements } from '../change/change.ts'
import { refusedAt, runStatements } from '../change/run.ts'
import { session } from '../session/session.ts'
import { ToolButton } from '../ui/controls.tsx'

/**
 * A change written as it was made, for a reader who chose to save that way: the statements
 * run at once, and the reader is told what ran, may see it as SQL, and may take it back.
 * Nothing here is a second way to write: the same statements, in the same transaction, as
 * the review dialog runs — they are only not waited for.
 *
 * What was written is kept for a while, each with what would take it back, so that Undo
 * (and Ctrl+Z in a grid) answers with the change that was just made.
 */
interface Written {
  id: string
  title: string
  statements: Statements
  /** What the statements answered with: what the new row is, where one was made. */
  results: readonly Result[]
  /** The statements that take the change back, given what its statements answered with. */
  undo?: (results: readonly Result[]) => Promise<Statements | null>
  /** What follows at once, before the rows are read again. */
  written?: (results: readonly Result[]) => void
  /** What follows once the rows have been read again. */
  done?: (results: readonly Result[]) => void
}

export type Result = Awaited<ReturnType<typeof runStatements>>[number]

const written: Written[] = []
/** How many changes are kept to be taken back. */
const MOST = 50
/** A name for each notice, told apart by the order they are shown in. */
let notices = 0
const noticeId = () => {
  notices += 1
  return `written-${notices}`
}

/** What a reader is told of a change written at once: that it was saved, and what may be done with it. */
function Saved({ entry }: { entry: Written }) {
  return (
    <Group gap="xs" justify="space-between" wrap="nowrap">
      <Text size="sm">{entry.title}: saved.</Text>
      <Group gap={4} wrap="nowrap">
        {entry.undo && (
          <ToolButton onClick={() => void writing.takeBack(entry)}>Take back</ToolButton>
        )}
        <ToolButton onClick={() => change.show(entry.title, entry.statements)}>
          Show the SQL
        </ToolButton>
      </Group>
    </Group>
  )
}

/** What a reader is told when a change could not be taken back. */
const notTaken = (message: string) =>
  notifications.show({ title: 'Not taken back', message, color: 'yellow' })

export const writing = {
  /**
   * Writes a change now, and answers with nothing where it was written, or with the refusal
   * and which statement of it was refused. `said` is what the change does, in words.
   */
  async now(what: {
    title: string
    statements: Statements
    said?: readonly string[]
    undo?: Written['undo']
    written?: Written['written']
    done?: Written['done']
  }): Promise<{ error: unknown; at?: number; results?: readonly Result[] }> {
    const signed = session.get()
    if (!signed) return { error: new Error('Nobody is signed in.') }
    let results: readonly Result[]
    try {
      results = await signed.db.exclusive((db) => runStatements(db, what.statements))
    } catch (error) {
      notifications.show({
        title: 'Not saved',
        message: describe(error).title,
        color: 'red',
      })
      return { error, at: refusedAt(error) }
    }
    const entry: Written = {
      id: noticeId(),
      title: what.title,
      statements: what.statements,
      results,
      undo: what.undo,
    }
    written.push(entry)
    if (written.length > MOST) written.shift()
    what.written?.(results)
    // The rows are read again before the reader is told, so that what is saved is what is shown.
    await changed(false)
    what.done?.(results)
    notifications.show({
      id: entry.id,
      color: 'teal',
      message: <Saved entry={entry} />,
      autoClose: entry.undo ? 10_000 : 5000,
    })
    return { error: null, results }
  },
  /** Takes back a change that was written at once. */
  async takeBack(entry: Written): Promise<boolean> {
    const signed = session.get()
    if (!signed) return false
    if (!written.includes(entry)) {
      notTaken('Another change was written after it, so this one is not the last.')
      return false
    }
    const statements = await entry.undo?.(entry.results)
    if (!statements?.length) {
      notTaken('The row it was made to is gone, or has changed since it was read.')
      return false
    }
    try {
      await signed.db.exclusive((db) => runStatements(db, statements))
    } catch (error) {
      notifications.show({ title: 'Not taken back', message: describe(error).title, color: 'red' })
      return false
    }
    written.splice(written.indexOf(entry), 1)
    notifications.hide(entry.id)
    await changed(false)
    notifications.show({ color: 'teal', message: `${entry.title}: taken back.` })
    return true
  },
  /** Takes back the last change written at once, where there is one. */
  async undo(): Promise<boolean> {
    const last = written.at(-1)
    return last ? writing.takeBack(last) : false
  },
}

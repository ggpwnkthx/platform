import { describe } from '@platform/core'
import { useSyncExternalStore } from 'react'
import { changed, tell } from '../app/read.ts'
import { session } from '../session/session.ts'
import { refusedAt, runStatements } from './run.ts'

export { destructive, refusedAt, statementOf } from './run.ts'

/**
 * Every write the interface makes goes this one way: the statements are shown, with their
 * values, before the button that runs them; they run as the reader, in one transaction;
 * and PostgreSQL's answer is shown. What runs is what was shown.
 *
 * A change the interface can say in words says them first (`said`), and the statements
 * stand one click away: the reader who reads SQL is not made to, and the reader who does
 * is not kept from it.
 */
import type { Statements } from './run.ts'
export type { Statement, Statements } from './run.ts'

/** What the statements of a change answered with: a row made is known by what its statement answered. */
export type Results = Awaited<ReturnType<typeof runStatements>>

interface Change {
  title: string
  statements: Statements
  /** Whether the statements change the model: then the catalog is read again. */
  model?: boolean
  /** What follows a change that ran, with what its statements answered with. */
  done?: (results: Results) => void
  /** What the change does, said in words: one line for each thing it does. */
  said?: readonly string[]
  /** What the button that runs it says, where neither "Run" nor "Save" says it. */
  verb?: string
  /** What a statement is of, in words, where PostgreSQL refuses that one: "row 12 of the file". */
  name?: (at: number) => string | undefined
  /**
   * The statements are shown at once, though the change is said in words. What takes
   * something away is not kept a click away.
   */
  showSql?: boolean
  /** What follows a change PostgreSQL refused: which of its statements it was, and what it said. */
  refused?: (at: number | undefined, error: unknown) => void
}

interface Pending extends Change {
  running: boolean
  error: unknown
  /** Whether the statements have run already: they are shown to a reader who asks to see them. */
  ran?: boolean
}
let pending: Pending | null = null
const listeners = new Set<() => void>()
const set = (next: Pending | null) => {
  pending = next
  for (const listener of listeners) listener()
}
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export const change = {
  /** Shows a change; nothing runs until the reader says so. */
  propose: (proposed: Change) => set({ ...proposed, running: false, error: null }),
  /** Shows statements that have run already: nothing more runs from them. */
  show: (title: string, statements: Statements) => {
    // A change the reader is in the middle of reviewing is not replaced by one already run.
    if (pending && !pending.ran) return
    set({ title, statements, running: false, error: null, ran: true })
  },
  cancel: () => set(null),
  async run() {
    const now = pending
    const signed = session.get()
    if (!now || !signed || now.running || now.ran) return
    set({ ...now, running: true, error: null })
    let results: Results
    try {
      results = await signed.db.exclusive((db) => runStatements(db, now.statements))
    } catch (error) {
      set({ ...now, running: false, error })
      now.refused?.(refusedAt(error), error)
      return
    }
    set(null)
    tell(`${now.title}: done.`)
    await changed(!!now.model)
    now.done?.(results)
  },
  /** The refusal, as words: for a test, or for the reader. */
  said: () => (pending?.error ? describe(pending.error).title : null),
}

export const usePending = () => useSyncExternalStore(subscribe, () => pending)
export const propose = change.propose

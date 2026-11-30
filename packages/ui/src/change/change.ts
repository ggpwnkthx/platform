import { describe } from '@platform/core'
import { useSyncExternalStore } from 'react'
import { changed, tell } from '../app/read.ts'
import { session } from '../session/session.ts'
import { runStatements } from './run.ts'

export { destructive, runStatements, statementOf } from './run.ts'

/**
 * Every write the interface makes goes this one way: the statements are shown, with their
 * values, before the button that runs them; they run as the reader, in one transaction;
 * and PostgreSQL's answer is shown. What runs is what was shown.
 */
import type { Statements } from './run.ts'
export type { Statement, Statements } from './run.ts'

export interface Change {
  title: string
  statements: Statements
  /** Whether the statements change the model: then the catalog is read again. */
  model?: boolean
  /** What follows a change that ran. */
  done?: () => void
}

interface Pending extends Change {
  running: boolean
  error: unknown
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
  cancel: () => set(null),
  async run() {
    const now = pending
    const signed = session.get()
    if (!now || !signed || now.running) return
    set({ ...now, running: true, error: null })
    try {
      await signed.db.exclusive((db) => runStatements(db, now.statements))
    } catch (error) {
      set({ ...now, running: false, error })
      return
    }
    set(null)
    tell(`${now.title}: done.`)
    await changed(!!now.model)
    now.done?.()
  },
  /** The refusal, as words: for a test, or for the reader. */
  said: () => (pending?.error ? describe(pending.error).title : null),
}

export const usePending = () => useSyncExternalStore(subscribe, () => pending)
export const propose = change.propose

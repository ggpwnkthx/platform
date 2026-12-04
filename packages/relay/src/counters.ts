import type { Log } from './log.ts'
import type { RelayMetrics } from './metrics.ts'
import type { Settings } from './settings.ts'

/** How many slots each holder has, and how many are held in all. */
export class Slots {
  readonly #held = new Map<string, number>()
  /** The slots held by everyone together. */
  total = 0

  /** The slots one holder has. */
  count(holder: string): number {
    return this.#held.get(holder) ?? 0
  }

  take(holder: string): void {
    this.total += 1
    this.#held.set(holder, this.count(holder) + 1)
  }

  release(holder: string): void {
    this.total -= 1
    const left = this.count(holder) - 1
    if (left > 0) this.#held.set(holder, left)
    else this.#held.delete(holder)
  }
}

/**
 * What one relay holds while it runs. A session takes its slots when it opens and gives them
 * back when it ends, and both happen far from the listener, so every session is given this.
 */
export interface Held {
  settings: Settings
  metrics: RelayMetrics
  log: Log
  /** The open sessions, by the address each came from. */
  addresses: Slots
  /** The sessions that have not signed in yet, by the address each came from. */
  loggingIn: Slots
  /** The sessions that have logged in, by role. */
  roles: Slots
  /** The backend keys of the live sessions: a cancellation is carried only for one of these. */
  keys: Set<string>
}

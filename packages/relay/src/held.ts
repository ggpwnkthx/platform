import type { Slots } from './counters.ts'
import type { Log } from './log.ts'
import type { RelayMetrics } from './metrics.ts'
import type { Settings } from './settings.ts'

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

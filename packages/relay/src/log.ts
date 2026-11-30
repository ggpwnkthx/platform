/**
 * The relay's log: one JSON object per line, on standard output. A line says what happened and
 * nothing else: no packet, no token, no credential ever reaches it.
 */

export type LogLevel = 'off' | 'info' | 'debug'

/** The levels the relay understands. */
export function logLevel(value: string | undefined): LogLevel {
  if (value === undefined || value === '') return 'info'
  if (value === 'off' || value === 'info' || value === 'debug') return value
  throw new Error('Invalid RELAY_LOG_LEVEL')
}

export class Logger {
  readonly #level: LogLevel

  constructor(level: LogLevel = 'info') {
    this.#level = level
  }

  /** Whether anything is written at all. */
  get enabled(): boolean {
    return this.#level !== 'off'
  }

  /** Something happened that an operator may want to know about. */
  info(event: string, fields: Record<string, unknown> = {}): void {
    if (this.#level === 'off') return
    this.#write('info', event, fields)
  }

  /** Something happened that only matters while looking into a session. */
  debug(event: string, fields: Record<string, unknown> = {}): void {
    if (this.#level !== 'debug') return
    this.#write('debug', event, fields)
  }

  #write(level: LogLevel, event: string, fields: Record<string, unknown>): void {
    const line = JSON.stringify({ ts: new Date().toISOString(), level, event, ...fields })
    console.log(line)
  }
}

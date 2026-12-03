export type LogLevel = 'off' | 'info' | 'debug'

/** The levels the relay understands. */
export function logLevel(value: string | undefined): LogLevel {
  if (value === undefined || value === '') return 'info'
  if (value === 'off' || value === 'info' || value === 'debug') return value
  throw new Error('Invalid RELAY_LOG_LEVEL')
}

/**
 * The relay's log: one JSON object per line, on standard output. A line says what happened and
 * nothing else: no packet, no token, no credential ever reaches it.
 */
export function logger(level: LogLevel = 'info') {
  return (event: string, fields: Record<string, unknown> = {}): void => {
    if (level === 'off') return
    console.log(JSON.stringify({ ts: new Date().toISOString(), level: 'info', event, ...fields }))
  }
}

export type Log = ReturnType<typeof logger>

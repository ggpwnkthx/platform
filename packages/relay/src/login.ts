import { Peer } from './channel.ts'
import { MAX_PENDING } from './limits.ts'
import type { RelayMetrics } from './metrics.ts'
import type { Admission, Outcome } from './outcome.ts'
import { authenticate, ClientError, startup, UpstreamError } from './protocol.ts'
import type { Pump } from './pump.ts'
import type { Settings } from './settings.ts'
import { AlpnError, secure, upstream } from './upstream.ts'

/** What a login ended in: a session, or a refusal. */
export type Login =
  | { kind: 'session'; key: string; user: string }
  | { kind: 'refused'; outcome: Outcome }
  | { kind: 'cancel'; packet: Buffer }

function protocolRefusal(metrics: RelayMetrics, error: unknown): Login {
  if (error instanceof ClientError) {
    metrics.auth.inc({ result: 'protocol_error' })
    return { kind: 'refused', outcome: 'protocol_error' }
  }
  metrics.upstreamFailures.inc({ reason: error instanceof UpstreamError ? 'protocol' : 'unknown' })
  return { kind: 'refused', outcome: 'upstream_failure' }
}

/**
 * The login: the startup packet, the OAuth challenge, and the session that follows.
 *
 * The relay reads the startup packet, so that it knows the role and the database, and it
 * answers the OAuth challenge, so that it knows the token is one PostgreSQL will accept and
 * how long it lives. Everything the browser sends after that is carried, not read.
 */
export async function login(
  settings: Settings,
  metrics: RelayMetrics,
  pump: Pump,
  /** Whether this role may have the session, and for how long. */
  admit: (user: string, expiry: number | null) => Admission
): Promise<Login> {
  let started: Awaited<ReturnType<typeof startup>>
  try {
    started = await startup(pump.client, settings.database)
  } catch (error) {
    return protocolRefusal(metrics, error)
  }
  if (started.kind === 'cancel') return { kind: 'cancel', packet: started.cancel }
  const roles = settings.allowedRoles ?? []
  if (roles.length > 0 && !roles.includes(started.user)) {
    metrics.auth.inc({ result: 'role_not_allowed' })
    return { kind: 'refused', outcome: 'role_refused' }
  }
  const socket = upstream(settings)
  const db = new Peer((bytes) => pump.toDatabase(bytes))
  // The listeners are registered before the handshake, so that the bytes PostgreSQL sends as
  // soon as it is connected are not missed.
  socket.on('data', (chunk: Buffer) => {
    db.push(new Uint8Array(chunk))
    if (db.inbox.buffered > MAX_PENDING) pump.fault('overload')
  })
  socket.on('error', () => {
    metrics.upstreamFailures.inc({ reason: 'socket' })
    pump.fault('upstream_failure')
  })
  socket.on('close', () => pump.fault('ok'))
  pump.attach(socket, db)
  try {
    await secure(socket)
  } catch (error) {
    metrics.upstreamFailures.inc({ reason: error instanceof AlpnError ? 'alpn' : 'tls' })
    return { kind: 'refused', outcome: 'upstream_failure' }
  }
  let denied: Outcome | undefined
  let key: string | undefined
  try {
    key = await authenticate(pump.client, db, started.packet, (expiry) => {
      const verdict = admit(started.user, expiry)
      if (!verdict.ok) {
        denied = verdict.outcome
        return false
      }
      return true
    })
  } catch (error) {
    if (denied) {
      metrics.auth.inc({ result: denied })
      return { kind: 'refused', outcome: denied }
    }
    return protocolRefusal(metrics, error)
  }
  if (!key) return { kind: 'refused', outcome: 'auth_refused' }
  return { kind: 'session', key, user: started.user }
}

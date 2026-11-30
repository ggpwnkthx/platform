import { Peer } from './channel.ts'
import type { Outcome } from './outcome.ts'
import { authenticate, ClientError, startup, UpstreamError } from './protocol.ts'
import type { Pump } from './pump.ts'
import type { State } from './state.ts'
import { upstream } from './upstream.ts'

/** Bytes queued for either end before the session is closed rather than grown. */
const MAX_PENDING = 4 * 1024 * 1024

/** What a login ended in: a session, or a refusal. */
export type Login =
  | { kind: 'session'; key: string; user: string }
  | { kind: 'refused'; outcome: Outcome }
  | { kind: 'cancel'; packet: Buffer }

/**
 * The login: the startup packet, the OAuth challenge, and the session that follows.
 *
 * The relay reads the startup packet, so that it knows the role and the database, and it
 * answers the OAuth challenge, so that it knows the token is one PostgreSQL will accept and
 * how long it lives. Everything the browser sends after that is carried, not read.
 */
export async function login(
  relay: State,
  pump: Pump,
  /** Whether this role may have the session, and for how long. */
  admit: (user: string, expiry: number | null) => boolean
): Promise<Login> {
  let started: Awaited<ReturnType<typeof startup>>
  try {
    started = await startup(pump.client, relay.database)
  } catch (error) {
    if (error instanceof ClientError) {
      relay.auth.add({ result: 'protocol_error' })
      return { kind: 'refused', outcome: 'protocol_error' }
    }
    if (error instanceof UpstreamError) {
      relay.upstreamFailures.add({ reason: 'protocol' })
      return { kind: 'refused', outcome: 'upstream_failure' }
    }
    relay.upstreamFailures.add({ reason: 'unknown' })
    return { kind: 'refused', outcome: 'upstream_failure' }
  }
  if (started.kind === 'cancel') return { kind: 'cancel', packet: started.cancel }
  if (!relay.allowsRole(started.user)) {
    relay.auth.add({ result: 'role_not_allowed' })
    return { kind: 'refused', outcome: 'role_refused' }
  }
  const socket = upstream(relay.settings)
  const db = new Peer((bytes) => pump.toDatabase(bytes))
  socket.on('data', (chunk: Buffer) => {
    db.push(new Uint8Array(chunk))
    if (db.inbox.buffered > MAX_PENDING) pump.fault('overload')
  })
  socket.on('error', () => {
    relay.upstreamFailures.add({ reason: 'socket' })
    pump.fault('upstream_failure')
  })
  socket.on('close', () => pump.fault('ok'))
  pump.attach(socket, db)
  try {
    await connected(socket)
  } catch {
    relay.upstreamFailures.add({ reason: 'tls' })
    return { kind: 'refused', outcome: 'upstream_failure' }
  }
  if (socket.alpnProtocol !== 'postgresql') {
    relay.upstreamFailures.add({ reason: 'alpn' })
    return { kind: 'refused', outcome: 'upstream_failure' }
  }
  let denied: Outcome | null = null
  let key: string | undefined
  try {
    key = await authenticate(pump.client, db, started.packet, (expiry) => {
      if (expiry !== null && Number.isFinite(expiry) && expiry <= Date.now()) {
        denied = 'auth_refused'
        return false
      }
      if (relay.roleCount(started.user) >= relay.perRole) {
        denied = 'role_refused'
        return false
      }
      return admit(started.user, expiry)
    })
  } catch (error) {
    if (denied) {
      relay.auth.add({ result: denied })
      return { kind: 'refused', outcome: denied }
    }
    if (error instanceof ClientError) {
      relay.auth.add({ result: 'protocol_error' })
      return { kind: 'refused', outcome: 'protocol_error' }
    }
    if (error instanceof UpstreamError) {
      relay.upstreamFailures.add({ reason: 'protocol' })
      return { kind: 'refused', outcome: 'upstream_failure' }
    }
    relay.upstreamFailures.add({ reason: 'unknown' })
    return { kind: 'refused', outcome: 'upstream_failure' }
  }
  if (!key) return { kind: 'refused', outcome: 'auth_refused' }
  return { kind: 'session', key, user: started.user }
}

/** The TLS handshake, or the failure of it. */
function connected(socket: import('node:tls').TLSSocket): Promise<void> {
  return new Promise((resolve, reject) => {
    socket.once('secureConnect', resolve)
    socket.once('error', reject)
  })
}

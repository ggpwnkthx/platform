import type { ServerWebSocket } from 'bun'
import type { Counters } from './counters.ts'
import { login } from './login.ts'
import type { Logger } from './log.ts'
import type { RelayMetrics } from './metrics.ts'
import { OUTCOME, type Admission, type Outcome } from './outcome.ts'
import { Pump, type SessionData } from './pump.ts'
import type { Settings } from './settings.ts'
import { AlpnError, secure, upstream } from './upstream.ts'

/** How long a session may take to log in. */
const AUTH_SECONDS = 10

/**
 * One session: a browser's connection, and the PostgreSQL session it carries.
 *
 * The relay does not forward bytes alone. It reads the startup packet, so that it knows the
 * role and the database, and it answers the OAuth challenge, so that it knows the token is
 * one PostgreSQL will accept and how long it lives.
 */
export class Session {
  readonly #settings: Settings
  readonly #metrics: RelayMetrics
  readonly #counters: Counters
  readonly #logger: Logger
  readonly #ws: ServerWebSocket<SessionData>
  readonly #pump: Pump
  readonly #startedAt = Date.now()
  #closed = false
  #authenticated = false
  #key: string | null = null
  #role: string | null = null
  #deadline: ReturnType<typeof setTimeout>
  #endsAt: number
  #lifetime: ReturnType<typeof setTimeout>

  constructor(
    settings: Settings,
    metrics: RelayMetrics,
    counters: Counters,
    logger: Logger,
    ws: ServerWebSocket<SessionData>
  ) {
    this.#settings = settings
    this.#metrics = metrics
    this.#counters = counters
    this.#logger = logger
    this.#ws = ws
    this.#pump = new Pump(ws, metrics, (outcome) => this.close(outcome))
    this.#deadline = setTimeout(() => this.close('auth_timeout'), AUTH_SECONDS * 1000)
    this.#endsAt = Date.now() + settings.ttl * 1000
    this.#lifetime = setTimeout(() => this.close('expired'), settings.ttl * 1000)
    this.run().catch(() => this.close('upstream_failure'))
  }

  /** The address the browser came from. */
  get ip(): string {
    return this.#ws.data.ip
  }

  async run(): Promise<void> {
    const answer = await login(this.#settings, this.#metrics, this.#pump, (user, expiry) =>
      this.admit(user, expiry)
    )
    if (this.#closed) return
    if (answer.kind === 'refused') return this.close(answer.outcome)
    if (answer.kind === 'cancel') return this.cancel(answer.packet)
    this.#key = answer.key
    this.#role = answer.user
    this.#authenticated = true
    this.#counters.addKey(answer.key)
    this.#metrics.auth.inc({ result: 'ok' })
    clearTimeout(this.#deadline)
    this.#pump.pumpClient()
    this.#pump.pumpDatabase()
  }

  /** A cancellation is a second session: it carries the backend key of a live one. */
  cancel(packet: Buffer): void {
    if (!this.#counters.hasKey(packet.subarray(8).toString('hex'))) {
      this.close('protocol_error')
      return
    }
    const socket = upstream(this.#settings)
    socket.on('error', () => {
      this.#metrics.upstreamFailures.inc({ reason: 'socket' })
      this.close('upstream_failure')
    })
    socket.once('close', () => this.close('ok'))
    // The handshake, and the ALPN the protocol needs, before the packet is carried.
    secure(socket).then(
      () => socket.end(packet),
      (error: unknown) => {
        // A handshake that failed was counted by the error listener above.
        if (error instanceof AlpnError) this.#metrics.upstreamFailures.inc({ reason: 'alpn' })
        socket.destroy()
        this.close('upstream_failure')
      }
    )
  }

  /**
   * Whether this role may have the session, and for how long.
   *
   * A token that has already expired ends the session before it starts, and a token that
   * expires sooner ends the session when it does. The role's slot is taken here, and given
   * back when the session ends.
   */
  admit(user: string, expiry: number | null): Admission {
    if (expiry !== null && Number.isFinite(expiry)) {
      if (expiry <= Date.now()) return { ok: false, outcome: 'auth_refused' }
      if (expiry < this.#endsAt) {
        const remaining = expiry - Date.now()
        clearTimeout(this.#lifetime)
        this.#lifetime = setTimeout(() => this.close('expired'), remaining)
      }
    }
    if (this.#counters.roleCount(user) >= this.#settings.perRole)
      return { ok: false, outcome: 'role_refused' }
    if (this.#closed || this.#ws.readyState !== 1) return { ok: false, outcome: 'protocol_error' }
    this.#counters.takeRole(user)
    this.#role = user
    return { ok: true }
  }

  /** What the browser sent. The protocol is binary: a text frame is not one. */
  receive(message: string | Buffer): void {
    if (this.#closed) return
    if (typeof message === 'string') {
      this.close('protocol_error')
      return
    }
    this.#pump.receive(message)
  }

  /** The browser's socket has room again. */
  flush(): void {
    this.#pump.flush()
  }

  /** The session ends, and the browser is told why. */
  close(outcome: Outcome): void {
    if (this.#closed) return
    this.#stop(outcome)
    const { code, reason } = OUTCOME[outcome]
    try {
      this.#ws.close(code, reason)
    } catch {
      // The socket is already gone.
    }
  }

  /** The session is over: the backend connection goes with it. */
  end(outcome: Outcome = 'client_closed'): void {
    if (this.#closed) return
    this.#stop(outcome)
  }

  /** The session is over: the timers stop, what it holds is given back, and it is counted. */
  #stop(outcome: Outcome): void {
    this.#closed = true
    clearTimeout(this.#deadline)
    clearTimeout(this.#lifetime)
    const role = this.#role
    this.#cleanup()
    this.#metrics.sessions.inc({ outcome })
    this.#logger.info('session.closed', {
      ip: this.ip,
      role,
      outcome,
      authenticated: this.#authenticated,
      duration_ms: Date.now() - this.#startedAt,
      bytes_in: this.#pump.bytesIn,
      bytes_out: this.#pump.bytesOut,
    })
  }

  /** What the session holds is given back: the backend, the key, and the role's slot. */
  #cleanup(): void {
    this.#pump.close()
    if (this.#key) {
      this.#counters.removeKey(this.#key)
      this.#key = null
    }
    if (this.#role) {
      this.#counters.releaseRole(this.#role)
      this.#role = null
    }
  }
}

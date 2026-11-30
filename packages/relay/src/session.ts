import type { ServerWebSocket } from 'bun'
import { OUTCOME, type Outcome } from './outcome.ts'
import { login } from './login.ts'
import { Pump, type SessionData } from './pump.ts'
import type { State } from './state.ts'
import { upstream } from './upstream.ts'

/** How long a session may take to log in. */
const AUTH_SECONDS = 10

/**
 * One session: a browser's connection, and the PostgreSQL session it carries.
 *
 * The relay no longer forwards bytes alone. It reads the startup packet, so that it knows
 * the role and the database, and it answers the OAuth challenge, so that it knows the token
 * is one PostgreSQL will accept and how long it lives.
 */
export class Session {
  readonly #relay: State
  readonly #ws: ServerWebSocket<SessionData>
  readonly #pump: Pump
  readonly #startedAt = Date.now()
  #closed = false
  #cleaned = false
  #authenticated = false
  #key: string | null = null
  #role: string | null = null
  #deadline: ReturnType<typeof setTimeout>
  #endsAt: number
  #lifetime: ReturnType<typeof setTimeout>

  constructor(relay: State, ws: ServerWebSocket<SessionData>) {
    this.#relay = relay
    this.#ws = ws
    this.#pump = new Pump(ws, relay, (outcome) => this.close(outcome))
    this.#deadline = setTimeout(() => this.close('auth_timeout'), AUTH_SECONDS * 1000)
    this.#endsAt = Date.now() + relay.ttl * 1000
    this.#lifetime = setTimeout(() => this.close('expired'), relay.ttl * 1000)
    this.run().catch(() => this.close('upstream_failure'))
  }

  /** The address the browser came from. */
  get ip(): string {
    return this.#ws.data.ip
  }

  /** The session's own lifetime, which a token may shorten. */
  get endsAt(): number {
    return this.#endsAt
  }

  async run(): Promise<void> {
    const answer = await login(this.#relay, this.#pump, (user, expiry) => this.admit(user, expiry))
    if (this.#closed) return
    if (answer.kind === 'refused') return this.close(answer.outcome)
    if (answer.kind === 'cancel') return this.cancel(answer.packet)
    this.#key = answer.key
    this.#role = answer.user
    this.#authenticated = true
    this.#relay.addKey(answer.key)
    this.#relay.auth.add({ result: 'ok' })
    clearTimeout(this.#deadline)
    this.#pump.pumpClient()
    this.#pump.pumpDatabase()
  }

  /** A cancellation is a second session: it carries the backend key of a live one. */
  cancel(packet: Buffer): void {
    if (!this.#relay.hasKey(packet.subarray(8).toString('hex'))) {
      this.close('protocol_error')
      return
    }
    const socket = upstream(this.#relay.settings)
    socket.on('error', () => {
      this.#relay.upstreamFailures.add({ reason: 'socket' })
      this.close('upstream_failure')
    })
    socket.once('secureConnect', () => {
      if (socket.alpnProtocol !== 'postgresql') {
        this.#relay.upstreamFailures.add({ reason: 'alpn' })
        this.close('upstream_failure')
        return
      }
      socket.end(packet)
    })
    socket.once('close', () => this.close('ok'))
  }

  /** The role this session asks for, and whether it may have it. */
  admit(user: string, expiry: number | null): boolean {
    if (this.#closed || this.#ws.readyState !== 1) return false
    if (expiry !== null && Number.isFinite(expiry) && expiry < this.#endsAt) {
      const remaining = expiry - Date.now()
      if (remaining <= 0) return false
      clearTimeout(this.#lifetime)
      this.#lifetime = setTimeout(() => this.close('expired'), remaining)
    }
    this.#relay.takeRole(user)
    this.#role = user
    return true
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
    this.#closed = true
    clearTimeout(this.#deadline)
    clearTimeout(this.#lifetime)
    this.finish(outcome)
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
    this.#closed = true
    clearTimeout(this.#deadline)
    clearTimeout(this.#lifetime)
    this.finish(outcome)
  }

  /** The session is over: the backend connection goes with it, and the session is counted. */
  private finish(outcome: Outcome): void {
    if (this.#cleaned) return
    const role = this.#role
    this.cleanup()
    this.#relay.sessions.add({ outcome })
    this.#relay.logger.info('session.closed', {
      ip: this.ip,
      role,
      outcome,
      authenticated: this.#authenticated,
      duration_ms: Date.now() - this.#startedAt,
      bytes_in: this.#pump.bytesIn,
      bytes_out: this.#pump.bytesOut,
    })
  }

  cleanup(): void {
    this.#cleaned = true
    this.#pump.close()
    if (this.#key) {
      this.#relay.removeKey(this.#key)
      this.#key = null
    }
    if (this.#role) {
      this.#relay.releaseRole(this.#role)
      this.#role = null
    }
  }
}

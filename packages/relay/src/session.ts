import type { ServerWebSocket } from 'bun'
import type { TLSSocket } from 'node:tls'
import { Peer } from './channel.ts'
import type { Held } from './held.ts'
import { HIGH_WATER, MAX_PENDING } from './limits.ts'
import { OUTCOME, type Outcome } from './outcome.ts'
import { authenticate, ClientError, startup, UpstreamError } from './protocol.ts'
import type { LoginSlot } from './login.ts'
import { secure, upstream } from './upstream.ts'

/** What Bun keeps for an upgraded socket. */
export interface SessionData {
  ip: string
  login: LoginSlot
  session?: RelaySession
}

/**
 * One session: a browser's connection, and the PostgreSQL session it carries. The relay reads
 * the startup packet, so that it knows the role and the database, and carries the login the
 * upstream asks for, so that it knows when the database has accepted it and how long the token
 * lives. Everything the browser sends after that is carried, not read. What the session holds —
 * its slots, its backend key and its upstream — it gives back when it ends.
 */
export class RelaySession {
  readonly #startedAt = Date.now()
  readonly #client = new Peer((bytes) => this.#toClient(bytes))
  readonly #db = new Peer((bytes) => this.#toDatabase(bytes))
  #socket?: TLSSocket
  #closed = false
  #key?: string
  #role?: string
  #endsAt: number
  /** The login's deadline, and then the session's lifetime. */
  #timer: ReturnType<typeof setTimeout>
  #bytesIn = 0
  #bytesOut = 0

  constructor(
    private readonly relay: Held,
    private readonly ws: ServerWebSocket<SessionData>
  ) {
    this.#endsAt = this.#startedAt + relay.settings.ttl * 1000
    this.#timer = setTimeout(() => this.close('auth_timeout'), relay.settings.loginSeconds * 1000)
    relay.addresses.take(ws.data.ip)
    relay.metrics.active.set(relay.addresses.total)
    this.#login().catch((error) => this.#refuse(error))
  }

  /** The login: the startup packet, the upstream's own challenge, and the session that follows. */
  async #login(): Promise<void> {
    const { settings, metrics, keys } = this.relay
    const { packet, user } = await startup(this.#client, settings.database)
    // A cancellation is a second session: it carries the backend key of a live one.
    if (user === undefined) {
      if (!keys.has(packet.subarray(8).toString('hex'))) throw new ClientError()
      ;(await this.#upstream()).end(packet)
      return
    }
    if (settings.allowedRoles?.length && !settings.allowedRoles.includes(user))
      throw new ClientError('role_refused', 'role_not_allowed')
    await this.#upstream()
    const admit = (expiry: number) => this.#admit(user, expiry)
    const key = await authenticate(this.#client, this.#db, packet, admit, settings.upstreamAuth)
    if (!key) return this.close('auth_refused')
    this.#key = key
    keys.add(key)
    metrics.auth.inc({ result: 'ok' })
    clearTimeout(this.#timer)
    this.#timer = setTimeout(() => this.close('expired'), this.#endsAt - Date.now())
    this.#carry()
  }

  /**
   * The upstream: heard from the moment it is made, so that nothing PostgreSQL sends is
   * missed, and its handshake waited for. The session ends when it does.
   */
  async #upstream(): Promise<TLSSocket> {
    const socket = upstream(this.relay.settings)
    this.#socket = socket
    socket.on('data', (chunk: Buffer) => this.#arrived(this.#db, chunk))
    socket.on('drain', () => this.#carry())
    socket.on('error', () => {
      this.relay.metrics.upstreamFailures.inc({ reason: 'socket' })
      this.close('upstream_failure')
    })
    socket.on('close', () => this.close('ok'))
    await secure(socket, this.relay.settings.upstreamAlpn === 'required')
    return socket
  }

  /**
   * Whether this role may have the session, and for how long: a token that has already expired
   * ends the session before it starts, and one that expires sooner ends the session when it
   * does. The role's slot is taken here, and the login slot is given back.
   */
  #admit(user: string, expiry: number): void {
    const { settings, roles } = this.relay
    if (expiry <= Date.now()) throw new ClientError('auth_refused')
    this.#endsAt = Math.min(this.#endsAt, expiry)
    if (roles.count(user) >= settings.perRole) throw new ClientError('role_refused')
    roles.take(user)
    this.#role = user
    this.ws.data.login.done()
  }

  /** The login failed. A session that is already over failed for the reason it ended with. */
  #refuse(error: unknown): void {
    if (this.#closed) return
    const { metrics } = this.relay
    if (error instanceof ClientError) metrics.auth.inc({ result: error.result })
    else
      metrics.upstreamFailures.inc({
        reason: error instanceof UpstreamError ? error.reason : 'unknown',
      })
    this.close(error instanceof ClientError ? error.outcome : 'upstream_failure')
  }

  /** What the browser sent. The protocol is binary: a text frame is not one. */
  receive(message: string | Buffer): void {
    if (this.#closed) return
    if (typeof message === 'string') {
      this.close('protocol_error')
      return
    }
    this.#bytesIn += message.length
    this.#arrived(this.#client, message)
  }

  /** Bytes from one end. What waits is bounded: nothing grows without a limit. */
  #arrived(from: Peer, bytes: Buffer): void {
    from.push(bytes)
    if (from.buffered > MAX_PENDING) this.close('overload')
    else this.#carry()
  }

  /**
   * Once the login is done, what has arrived from either end goes to the other, and PostgreSQL
   * is written to once at a time: what the browser sends meanwhile is kept, up to the limit.
   */
  #carry(): void {
    if (!this.#key) return
    if (this.#db.buffered) this.#toClient(this.#db.take())
    if (this.#client.buffered && !this.#socket?.writableNeedDrain)
      this.#toDatabase(this.#client.take())
  }

  /** Bytes for the browser. While its socket is full, PostgreSQL is not read. */
  #toClient(bytes: Buffer): void {
    const { metrics } = this.relay
    this.ws.send(bytes)
    this.#bytesOut += bytes.length
    metrics.bytes.inc({ direction: 'to_client' }, bytes.length)
    const queued = this.ws.getBufferedAmount()
    metrics.pending.set({ direction: 'to_client' }, queued)
    if (queued > HIGH_WATER) this.#socket?.pause()
  }

  /** The browser's socket has room again: PostgreSQL is read again. */
  flush(): void {
    this.#socket?.resume()
  }

  /** Bytes for PostgreSQL. */
  #toDatabase(bytes: Buffer): void {
    const { metrics } = this.relay
    this.#socket?.write(bytes)
    metrics.bytes.inc({ direction: 'to_database' }, bytes.length)
    metrics.pending.set({ direction: 'to_database' }, this.#socket?.writableLength ?? 0)
  }

  /** The session ends: what it holds is given back, it is counted, and the browser is told why. */
  close(outcome: Outcome): void {
    if (this.#closed) return
    this.#closed = true
    const { metrics, log, addresses, roles, keys } = this.relay
    clearTimeout(this.#timer)
    this.#client.fail()
    this.#db.fail()
    this.#socket?.destroy()
    if (this.#key) keys.delete(this.#key)
    if (this.#role) roles.release(this.#role)
    if (!this.#role) this.ws.data.login.done() // not admitted: it still holds its login slot
    addresses.release(this.ws.data.ip)
    metrics.active.set(addresses.total)
    metrics.sessions.inc({ outcome })
    log('session.closed', {
      ip: this.ws.data.ip,
      role: this.#role ?? null,
      outcome,
      authenticated: this.#key !== undefined,
      duration_ms: Date.now() - this.#startedAt,
      bytes_in: this.#bytesIn,
      bytes_out: this.#bytesOut,
    })
    this.ws.close(OUTCOME[outcome].code, OUTCOME[outcome].reason)
  }
}

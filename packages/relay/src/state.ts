import type { Server, ServerWebSocket } from 'bun'
import { Counters } from './counters.ts'
import { Gate } from './gate.ts'
import type { Metric, Metrics } from './metrics.ts'
import { RelayMetrics } from './relay-metrics.ts'
import { Session } from './session.ts'
import type { SessionData } from './pump.ts'
import type { Settings } from './settings.ts'

/**
 * What the relay lets a session do, and what it counts.
 *
 * The session reads the startup packet and answers the OAuth challenge itself, so it needs
 * the relay's settings, the counters the relay keeps, and the metrics it writes into.
 */
export interface State extends SessionMetrics {
  readonly settings: Settings
  /** The database a session may open. */
  readonly database: string
  /** How long a session may last. */
  readonly ttl: number
  /** How many sessions one role may hold. */
  readonly perRole: number
  /** Whether this role may be asked for at all. */
  allowsRole(role: string): boolean
  readonly logger: { info(event: string, data: Record<string, unknown>): void }
  roleCount(role: string): number
  takeRole(role: string): void
  releaseRole(role: string): void
  hasKey(key: string): boolean
  addKey(key: string): void
  removeKey(key: string): void
}

/** The metrics a session writes into. */
export interface SessionMetrics {
  readonly auth: { add(data: { result: string }): void }
  readonly sessions: { add(data: { outcome: string }): void }
  readonly upstreamFailures: { add(data: { reason: string }): void }
  readonly bytes: { add(data: { direction: string }, value: number): void }
  readonly pending: { set(data: { direction: string }, value: number): void }
}

/**
 * What the relay knows while it runs: how many sessions are open, how many one address and
 * one role may hold, and the metrics that say so.
 */
export class RelayState implements State, SessionMetrics {
  readonly #cfg: Settings
  readonly #logger: { info(event: string, data: Record<string, unknown>): void }
  readonly #counters = new Counters()
  readonly #allowed: Set<string> | null
  readonly #gate: Gate
  /** The metrics a session writes into. */
  readonly upgrades: Metric
  readonly sessions: Metric
  readonly auth: Metric
  readonly upstreamFailures: Metric
  readonly active: Metric
  readonly bytes: Metric
  readonly pending: Metric
  #sessionsOpen = 0

  constructor(
    cfg: Settings,
    metrics: Metrics,
    logger: { info(event: string, data: Record<string, unknown>): void }
  ) {
    this.#cfg = cfg
    this.#logger = logger
    this.#allowed = cfg.allowedRoles?.length ? new Set(cfg.allowedRoles) : null
    const families = new RelayMetrics(metrics)
    this.upgrades = families.upgrades
    this.sessions = families.sessions
    this.auth = families.auth
    this.upstreamFailures = families.upstreamFailures
    this.active = families.active
    this.bytes = families.bytes
    this.pending = families.pending
    this.#gate = new Gate(
      cfg,
      () => this.#sessionsOpen,
      (ip) => this.#counters.addressCount(ip),
      (reason, status, ip) => this.denied(reason, status, ip)
    )
  }

  /** The configuration the relay runs under. */
  get settings(): Settings {
    return this.#cfg
  }

  /** The database the browser may name. */
  get database(): string {
    return this.#cfg.database
  }

  /** How long a session may last. */
  get ttl(): number {
    return this.#cfg.ttl
  }

  /** How many sessions one role may hold. */
  get perRole(): number {
    return this.#cfg.perRole
  }

  /** Whether this role may be asked for at all. */
  allowsRole(role: string): boolean {
    return this.#allowed ? this.#allowed.has(role) : true
  }

  /** The relay's log, for a session to write into. */
  get logger(): { info(event: string, data: Record<string, unknown>): void } {
    return this.#logger
  }

  /** The request for a session, and the answer to it. */
  fetch(request: Request, bun: Server<SessionData>): Response | undefined {
    const answer = this.#gate.fetch(request, bun)
    if (answer === undefined) this.upgrades.add({ result: 'upgraded' })
    return answer
  }

  /** An upgrade that was refused, and what it is counted as. */
  private denied(reason: string, status: number, ip: string | undefined): Response {
    this.upgrades.add({ result: 'denied_' + reason })
    this.#logger.info('upgrade.denied', { reason, ip: ip ?? null })
    const headers = status === 503 ? { 'retry-after': '1' } : undefined
    return new Response(
      status === 403 ? 'Forbidden' : status === 429 ? 'Too Many Requests' : 'Busy',
      {
        status,
        headers,
      }
    )
  }

  /** A session begins: it is counted, and it holds a slot for its address. */
  open(ws: ServerWebSocket<SessionData>): void {
    const ip = ws.data.ip
    this.#sessionsOpen += 1
    this.#counters.takeAddress(ip)
    this.active.set({}, this.#sessionsOpen)
    ws.data.session = new Session(this, ws)
  }

  /** What the browser sent. */
  message(ws: ServerWebSocket<SessionData>, message: string | Buffer): void {
    ws.data.session?.receive(message)
  }

  /** A session ends: it is counted, and its address's slot is given back. */
  close(ws: ServerWebSocket<SessionData>): void {
    const session = ws.data.session
    if (!session) return
    ws.data.session = undefined
    this.#sessionsOpen -= 1
    this.active.set({}, this.#sessionsOpen)
    session.end('client_closed')
    this.#counters.releaseAddress(session.ip)
  }

  /** The browser's socket has room again. */
  drain(ws: ServerWebSocket<SessionData>): void {
    ws.data.session?.flush()
  }

  /** The number of sessions this role holds. */
  roleCount(role: string): number {
    return this.#counters.roleCount(role)
  }

  /** Take a slot for this role. */
  takeRole(role: string): void {
    this.#counters.takeRole(role)
  }

  /** Give the slot back. */
  releaseRole(role: string): void {
    this.#counters.releaseRole(role)
  }

  hasKey(key: string): boolean {
    return this.#counters.hasKey(key)
  }

  addKey(key: string): void {
    this.#counters.addKey(key)
  }

  removeKey(key: string): void {
    this.#counters.removeKey(key)
  }
}

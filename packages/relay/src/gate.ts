import type { Server } from 'bun'
import type { Counters } from './counters.ts'
import type { Logger } from './log.ts'
import type { RelayMetrics } from './metrics.ts'
import type { SessionData } from './pump.ts'
import type { Settings } from './settings.ts'

/**
 * The admission of a session: the origin, the limits, and the rate.
 *
 * The gate answers every request the relay's listener gets: whether it is healthy, whether it
 * is ready for another session, and the upgrade that opens one. An upgrade it refuses is
 * counted and logged, and the browser is told why in the status.
 */
export class Gate {
  #windowStart = Date.now()
  #attempts = 0

  constructor(
    private readonly settings: Settings,
    private readonly counters: Counters,
    private readonly metrics: RelayMetrics,
    private readonly logger: Logger
  ) {}

  /** The request for a session, and the answer to it. */
  fetch(request: Request, bun: Server<SessionData>): Response | undefined {
    const path = new URL(request.url).pathname
    if (path === '/health') return new Response('ok', { status: 200 })
    // The relay is ready while it can still admit a session.
    if (path === '/ready')
      return this.counters.open >= this.settings.max
        ? new Response('busy', { status: 503 })
        : new Response('ready', { status: 200 })
    if (path !== '/pg') return new Response('not found', { status: 404 })
    const origin = request.headers.get('origin')
    const ip = bun.requestIP(request)?.address
    if (!ip) return this.denied('no_address', 403, undefined)
    if (!origin || !this.settings.origins.includes(origin)) return this.denied('origin', 403, ip)
    const now = Date.now()
    if (now - this.#windowStart >= 1000) {
      this.#windowStart = now
      this.#attempts = 0
    }
    if (this.counters.open >= this.settings.max) return this.denied('max_sessions', 503, ip)
    if (this.counters.addressCount(ip) >= this.settings.perIP) return this.denied('per_ip', 503, ip)
    if (++this.#attempts > this.settings.max) return this.denied('rate', 429, ip)
    if (!bun.upgrade(request, { data: { ip } })) return this.denied('upgrade_failed', 403, ip)
    this.metrics.upgrades.inc({ result: 'upgraded' })
    return undefined
  }

  /** An upgrade that was refused, and what it is counted as. */
  private denied(reason: string, status: number, ip: string | undefined): Response {
    this.metrics.upgrades.inc({ result: 'denied_' + reason })
    this.logger.info('upgrade.denied', { reason, ip: ip ?? null })
    const headers = status === 503 ? { 'retry-after': '1' } : undefined
    return new Response(
      status === 403 ? 'Forbidden' : status === 429 ? 'Too Many Requests' : 'Busy',
      {
        status,
        headers,
      }
    )
  }
}

import type { Server } from 'bun'
import type { SessionData } from './pump.ts'
import type { Settings } from './settings.ts'

/**
 * The gate the browser comes through: the request for a session, and the answer to it.
 *
 * The relay answers the network itself, so it checks everything about a request before it
 * admits one: the path it answers on, the origin the site has, the address, and how many
 * sessions are already open.
 */
export class Gate {
  #windowStart = Date.now()
  #attempts = 0

  constructor(
    private readonly cfg: Settings,
    /** How many sessions are open now. */
    private readonly open: () => number,
    /** How many sessions this address holds. */
    private readonly perAddress: (ip: string) => number,
    /** An upgrade that was refused, and what it is counted as. */
    private readonly denied: (reason: string, status: number, ip: string | undefined) => Response
  ) {}

  /** The request for a session, and the answer to it. */
  fetch(request: Request, bun: Server<SessionData>): Response | undefined {
    const path = new URL(request.url).pathname
    if (path === '/health') return new Response('ok', { status: 200 })
    // The relay is ready while it can still admit a session.
    if (path === '/ready')
      return this.open() >= this.cfg.max
        ? new Response('busy', { status: 503 })
        : new Response('ready', { status: 200 })
    if (path !== '/pg') return new Response('not found', { status: 404 })
    const origin = request.headers.get('origin')
    const ip = bun.requestIP(request)?.address
    if (!ip) return this.denied('no_address', 403, undefined)
    if (!origin || !this.cfg.origins.includes(origin)) return this.denied('origin', 403, ip)
    const now = Date.now()
    if (now - this.#windowStart >= 1000) {
      this.#windowStart = now
      this.#attempts = 0
    }
    if (this.open() >= this.cfg.max) return this.denied('max_sessions', 503, ip)
    if (this.perAddress(ip) >= this.cfg.perIP) return this.denied('per_ip', 503, ip)
    if (++this.#attempts > this.cfg.max) return this.denied('rate', 429, ip)
    if (!bun.upgrade(request, { data: { ip } })) return this.denied('upgrade_failed', 403, ip)
    return undefined
  }
}

import type { Server } from 'bun'
import type { Held } from './counters.ts'
import type { SessionData } from './session.ts'

/**
 * The admission of a session: the origin, the limits, and the rate.
 *
 * The gate answers every request the relay's listener gets: whether it is healthy, whether it
 * is ready for another session, and the upgrade that opens one. An upgrade it refuses is
 * counted and logged, and the browser is told why in the status.
 */
export function gate({ settings, metrics, log, addresses }: Held) {
  let windowStart = Date.now()
  let attempts = 0
  const denied = (reason: string, status: 403 | 429 | 503, ip?: string): Response => {
    metrics.upgrades.inc({ result: 'denied_' + reason })
    log('upgrade.denied', { reason, ip: ip ?? null })
    return new Response({ 403: 'Forbidden', 429: 'Too Many Requests', 503: 'Busy' }[status], {
      status,
      headers: status === 503 ? { 'retry-after': '1' } : undefined,
    })
  }
  return (request: Request, bun: Server<SessionData>): Response | undefined => {
    const path = new URL(request.url).pathname
    if (path === '/health') return new Response('ok')
    // The relay is ready while it can still admit a session.
    if (path === '/ready')
      return addresses.total >= settings.max
        ? new Response('busy', { status: 503 })
        : new Response('ready')
    if (path !== '/pg') return new Response('not found', { status: 404 })
    const origin = request.headers.get('origin')
    const ip = bun.requestIP(request)?.address
    if (!ip) return denied('no_address', 403)
    if (!origin || !settings.origins.includes(origin)) return denied('origin', 403, ip)
    const now = Date.now()
    if (now - windowStart >= 1000) {
      windowStart = now
      attempts = 0
    }
    if (addresses.total >= settings.max) return denied('max_sessions', 503, ip)
    if (addresses.count(ip) >= settings.perIP) return denied('per_ip', 503, ip)
    if (++attempts > settings.max) return denied('rate', 429, ip)
    if (!bun.upgrade(request, { data: { ip } })) return denied('upgrade_failed', 403, ip)
    metrics.upgrades.inc({ result: 'upgraded' })
    return undefined
  }
}

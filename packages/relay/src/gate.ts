import type { Server } from 'bun'
import { isIP } from 'node:net'
import type { Held } from './held.ts'
import { MAX_TRACKED_ADDRESSES } from './limits.ts'
import { LoginSlot } from './login.ts'
import type { SessionData } from './session.ts'
import type { Settings } from './settings.ts'

/**
 * The address a session is counted by. It is the peer of the connection, unless the relay is
 * told that an edge terminates TLS in front of it and is the only way to its listener: then it
 * is the rightmost X-Forwarded-For, which is the edge's own entry and what a client wrote is
 * to the left of it. A request that carries no address there is counted as the peer, which is
 * the edge, so one address's limits hold for everyone together rather than for nobody.
 */
function addressOf(settings: Settings, request: Request, bun: Server<SessionData>) {
  const peer = bun.requestIP(request)?.address
  if (settings.peer !== 'forwarded') return peer
  const forwarded = (request.headers.get('x-forwarded-for') ?? '').split(',').pop()?.trim()
  return forwarded && isIP(forwarded) ? forwarded : peer
}

/**
 * The admission of a session: the origin, the limits, and the rate.
 *
 * The gate answers every request the relay's listener gets: whether it is healthy, whether it
 * is ready for another session, and the upgrade that opens one. An upgrade it refuses is
 * counted and logged, and the browser is told why in the status.
 *
 * A session that is opened and never signs in holds a slot of the relay for as long as it is
 * allowed to log in, and anyone may open one. So two limits are kept beside the sessions
 * themselves: how many may be logging in at once, which the gate holds for a session until
 * the database has accepted its token or it ends, and how often one address may ask, which is
 * that address's own and cannot be spent by another.
 */
export function gate(relay: Held) {
  const { settings, metrics, log, addresses, loggingIn } = relay
  /** What each address asked for in the second it is in: its own, never another's. */
  const asked = new Map<string, { at: number; count: number }>()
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
    const ip = addressOf(settings, request, bun)
    if (!ip) return denied('no_address', 403)
    if (!origin || !settings.origins.includes(origin)) return denied('origin', 403, ip)
    // The rate is asked before anything else is given out, and it counts what was refused too.
    const now = Date.now()
    const held = asked.get(ip)
    const second = held && now - held.at < 1000 ? held : { at: now, count: 0 }
    second.count += 1
    // Set again, so that the address asked last is forgotten last.
    asked.delete(ip)
    asked.set(ip, second)
    if (asked.size > MAX_TRACKED_ADDRESSES) asked.delete(asked.keys().next().value!)
    if (second.count > settings.upgradesPerIP) return denied('rate', 429, ip)
    if (addresses.total >= settings.max) return denied('max_sessions', 503, ip)
    if (addresses.count(ip) >= settings.perIP) return denied('per_ip', 503, ip)
    if (loggingIn.total >= settings.maxLoggingIn) return denied('logging_in', 503, ip)
    // Taken before the upgrade, so that a burst of them cannot open more sessions than may be
    // logging in. The session that opens is given the slot, and gives it back once it has
    // signed in, or when it ends.
    const login = new LoginSlot(relay, ip)
    if (!bun.upgrade(request, { data: { ip, login } })) {
      login.done()
      return denied('upgrade_failed', 403, ip)
    }
    metrics.upgrades.inc({ result: 'upgraded' })
    return undefined
  }
}

/**
 * The answers the issuer gives: JSON for the API, and redirects for the browser.
 */
import type { Config } from '../config/types.ts'

/** What the server knows of the connection: Bun's server, which knows the peer's address. */
export interface Peer {
  requestIP(request: Request): { address: string } | null
}

/** The headers that let the asking origin read an answer, when the configuration allows it. */
export const cors = (config: Config, request: Request): Record<string, string> => {
  const origin = request.headers.get('origin')
  return origin && (config.allowedOrigins.includes(origin) || config.allowedOrigins.includes('*'))
    ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' }
    : {}
}

/**
 * The origin the client's own pages are drawn at, and the only one that may answer one.
 * The answer to a page is a form post, which a browser sends from any site without asking
 * first, so the origin is the one thing that says the answer is the page's own.
 */
export const siteOrigin = (config: Config) => new URL(config.frontend.site).origin

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache', ...headers },
  })
export const oauthError = (error: string, description: string, status = 400) =>
  json({ error, error_description: description }, status)
export const redirect = (location: string) =>
  new Response(null, { status: 303, headers: { Location: location } })

/**
 * Who is asking: the peer, or, when the peer is a proxy the configuration trusts, the
 * address it says it forwarded for. X-Forwarded-For is read from the right, past the
 * trusted proxies, so an address a client wrote there itself is never the one used.
 */
export const addressOf = (config: Config, request: Request, peer?: Peer) => {
  let address = peer?.requestIP(request)?.address ?? 'unknown'
  const trusted = (a: string) => config.trustedProxies.includes(a.replace(/^::ffff:/, ''))
  const forwarded = (request.headers.get('x-forwarded-for') ?? '')
    .split(',')
    .map((a) => a.trim())
    .filter(Boolean)
  while (forwarded.length && trusted(address)) address = forwarded.pop()!
  return address
}

/** A typed login, as the log keeps it: an address, or not, since a password is sometimes typed there. */
export const loggable = (login: string) =>
  /^[^@\s]+@[^@\s]+$/.test(login) ? login : '(not an address)'

/**
 * The answers the issuer gives: JSON for the API, redirects for the browser, and the pages
 * for a person to read.
 */
import type { Config } from '../config/types.ts'
import type { Pages } from '../pages/render.ts'
import type { Peer } from './types.ts'

const STATUS: Record<number, string> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  404: 'Not Found',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
  502: 'Bad Gateway',
}

export interface Responders {
  cors(request: Request): Record<string, string>
  json(request: Request, body: unknown, status?: number, headers?: Record<string, string>): Response
  oauthError(request: Request, error: string, description: string, status?: number): Response
  redirect(location: string): Response
  errorPage(status: number, message: string): Response
  tooMany(seconds: number): Response
  form(request: Request): Promise<URLSearchParams>
  addressOf(request: Request, peer?: Peer): string
}

export function createResponders(config: Config, pages: Pages): Responders {
  const cors = (request: Request): Record<string, string> => {
    const origin = request.headers.get('origin')
    if (!origin || !(config.allowedOrigins.includes(origin) || config.allowedOrigins.includes('*')))
      return {}
    return { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' }
  }
  const json = (
    request: Request,
    body: unknown,
    status = 200,
    headers: Record<string, string> = {}
  ) =>
    Response.json(body, {
      status,
      headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache', ...cors(request), ...headers },
    })
  const oauthError = (request: Request, error: string, description: string, status = 400) =>
    json(request, { error, error_description: description }, status)
  const redirect = (location: string) =>
    new Response(null, { status: 303, headers: { Location: location } })
  const errorPage = (status: number, message: string) =>
    pages.page({ page: 'error', status, title: STATUS[status] ?? `${status}`, message }, status)
  const form = async (request: Request) => new URLSearchParams(await request.text())
  const tooMany = (seconds: number) => {
    const page = errorPage(
      429,
      `Too many failed attempts. Try again in ${Math.ceil(seconds / 60)} minute${seconds > 60 ? 's' : ''}.`
    )
    page.headers.set('Retry-After', `${seconds}`)
    return page
  }

  /**
   * Who is asking: the peer, or, when the peer is a proxy the configuration trusts, the
   * address it says it forwarded for. X-Forwarded-For is read from the right, past the
   * trusted proxies, so an address a client wrote there itself is never the one used.
   */
  const addressOf = (request: Request, peer?: Peer) => {
    let address = peer?.requestIP(request)?.address ?? 'unknown'
    const trusted = (a: string) => config.trustedProxies.includes(a.replace(/^::ffff:/, ''))
    if (!trusted(address)) return address
    const forwarded = (request.headers.get('x-forwarded-for') ?? '')
      .split(',')
      .map((a) => a.trim())
      .filter(Boolean)
    while (forwarded.length && trusted(address)) address = forwarded.pop()!
    return address
  }

  return { cors, json, oauthError, redirect, errorPage, tooMany, form, addressOf }
}

/** A typed login, as the log keeps it: an address, or not, since a password is sometimes typed there. */
export const loggable = (login: string) =>
  /^[^@\s]+@[^@\s]+$/.test(login) ? login : '(not an address)'

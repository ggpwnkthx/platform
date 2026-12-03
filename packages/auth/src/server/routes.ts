/**
 * The issuer's endpoints, every one under the issuer's path:
 *
 *   GET  /.well-known/openid-configuration   discovery
 *   GET  /keys                               the signing keys (JWKS)
 *   GET  /auth                               authorization code flow; PKCE (S256) for public clients
 *   GET  /auth/{connector}, POST /auth/local the chosen way of signing in
 *   GET  /callback                           an upstream OIDC provider's answer
 *   POST /token                              authorization_code, refresh_token and device_code grants
 *   POST /device/code                        device authorization (RFC 8628), as libpq asks for it
 *   GET  /device, POST /device               where a person types a device's code
 *   GET  /assets/*, …, /robots.txt           the pages' files (src/pages/render.ts)
 *   GET  /healthz
 */
import type { Context } from './context.ts'
import { deviceCode, devicePage } from './device.ts'
import { token } from './grants.ts'
import { callback, connector } from './connector.ts'
import { authorize } from './signin.ts'
import type { Peer } from './types.ts'

/** The paths the browser may ask about from another origin. */
const corsPaths = new Set(['/.well-known/openid-configuration', '/keys', '/token', '/device/code'])

export async function route(ctx: Context, request: Request, peer?: Peer): Promise<Response> {
  const url = new URL(request.url)
  const base = ctx.base
  if (base && url.pathname !== base && !url.pathname.startsWith(`${base}/`))
    return new Response('Not found', { status: 404 })
  const path = url.pathname.slice(base.length) || '/'
  const { method } = request
  if (method === 'OPTIONS' && corsPaths.has(path)) {
    const headers = ctx.respond.cors(request)
    if (headers['Access-Control-Allow-Origin']) {
      headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS'
      headers['Access-Control-Allow-Headers'] =
        request.headers.get('access-control-request-headers') ??
        'Authorization, Content-Type, Accept'
      headers['Access-Control-Max-Age'] = '600'
    }
    return new Response(null, { status: 204, headers })
  }
  const get = method === 'GET' || method === 'HEAD'
  if (get && path === '/.well-known/openid-configuration')
    return ctx.respond.json(request, ctx.discovery, 200, {
      'Cache-Control': 'public, max-age=60',
    })
  if (get && path === '/keys')
    return ctx.respond.json(request, ctx.signer.jwks, 200, {
      'Cache-Control': 'public, max-age=60',
    })
  if (get && path === '/auth') return authorize(ctx, url)
  if (path.startsWith('/auth/') && (get || method === 'POST')) {
    let id: string
    try {
      id = decodeURIComponent(path.slice(6))
    } catch {
      return new Response('Not found', { status: 404 })
    }
    if (method === 'POST' && id !== 'local')
      return new Response('Method not allowed', { status: 405 })
    return connector(ctx, request, url, id, peer)
  }
  if (get && path === '/callback') return callback(ctx, request, url, peer)
  if (method === 'POST' && path === '/token') return token(ctx, request)
  if (method === 'POST' && path === '/device/code') return deviceCode(ctx, request)
  if ((get || method === 'POST') && path === '/device') return devicePage(ctx, request, url, peer)
  if (get && path === '/healthz') {
    await ctx.storage.ping()
    return new Response('ok')
  }
  if (get) {
    const file = ctx.pages.file(path.slice(1))
    if (file) return file
  }
  return new Response('Not found', { status: 404 })
}

/**
 * The issuer's endpoints, every one under the issuer's path:
 *
 *   GET  /.well-known/openid-configuration   discovery
 *   GET  /keys                               the signing keys (JWKS)
 *   GET  /auth                               authorization code flow; PKCE (S256) for public clients
 *   GET  /auth/{connector}                   the chosen way of signing in
 *   GET  /callback                           an upstream OIDC provider's answer
 *   POST /token                              authorization_code, refresh_token and device_code grants
 *   POST /device/code                        device authorization (RFC 8628), as libpq asks for it
 *   GET  /device                             where a person types a device's code
 *   GET  /interaction/{handle}               the page the client is to draw, and its state
 *   POST /interaction/{handle}               the answer to it
 *   GET  /healthz
 *
 * The issuer draws no page: it says which page is to be shown and what is on it, and the
 * client draws it (src/server/interaction.ts).
 */
import type { Context } from './context.ts'
import { interact } from './answer.ts'
import { deviceCode, devicePage } from './device.ts'
import { token } from './grants.ts'
import { callback, connector } from './connector.ts'
import { authorize } from './signin.ts'
import type { Peer } from './types.ts'

/** The paths the browser may ask about from another origin. */
const corsPaths = new Set(['/.well-known/openid-configuration', '/keys', '/token', '/device/code'])
/** The interactions are asked about from the client's own origin, which is the site's. */
const isCORS = (path: string) => corsPaths.has(path) || path.startsWith('/interaction/')

export async function route(ctx: Context, request: Request, peer?: Peer): Promise<Response> {
  const url = new URL(request.url)
  const base = ctx.base
  if (base && url.pathname !== base && !url.pathname.startsWith(`${base}/`))
    return new Response('Not found', { status: 404 })
  const path = url.pathname.slice(base.length) || '/'
  const { method } = request
  if (method === 'OPTIONS' && isCORS(path)) {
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
  if (get && path.startsWith('/auth/')) {
    let id: string
    try {
      id = decodeURIComponent(path.slice(6))
    } catch {
      return new Response('Not found', { status: 404 })
    }
    return connector(ctx, url, id)
  }
  if (get && path === '/callback') return callback(ctx, request, url, peer)
  if (method === 'POST' && path === '/token') return token(ctx, request)
  if (method === 'POST' && path === '/device/code') return deviceCode(ctx, request)
  if (get && path === '/device') return devicePage(ctx, url)
  const interaction = /^\/interaction\/([^/]+)$/.exec(path)
  if (interaction && (get || method === 'POST'))
    return interact(ctx, request, interaction[1]!, peer)
  if (get && path === '/healthz') {
    await ctx.storage.ping()
    return new Response('ok')
  }
  return new Response('Not found', { status: 404 })
}

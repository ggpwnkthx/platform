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
import type { Context } from './app.ts'
import { callback, connector, passwordAnswer } from './connector.ts'
import { deviceAnswer, deviceCode, devicePage } from './device.ts'
import { token } from './grants.ts'
import { addressOf, cors, json, oauthError, type Peer, siteOrigin } from './http.ts'
import { page } from './interaction.ts'
import { authorize } from './signin.ts'
import { authenticate, DEVICE_GRANT, SCOPES } from './tokens.ts'

/** The paths the browser may ask about from another origin. */
const corsPaths = new Set(['/.well-known/openid-configuration', '/keys', '/token', '/device/code'])
/** The interactions are asked about from the client's own origin, which is the site's. */
const isCORS = (path: string) => corsPaths.has(path) || path.startsWith('/interaction/')

/**
 * The endpoints that make something: a sign-in, a code, a token, a device's code. Anyone may
 * ask them for anything, so each address has a rate of its own, and one address cannot fill
 * what the issuer holds in flight.
 */
const makes = (path: string) =>
  path === '/auth' ||
  path === '/token' ||
  path === '/device' ||
  path === '/device/code' ||
  path === '/callback' ||
  path.startsWith('/auth/')

/** What the issuer publishes about itself: where every endpoint is and what it understands. */
const discovery = (issuer: string) => ({
  issuer,
  authorization_endpoint: `${issuer}/auth`,
  token_endpoint: `${issuer}/token`,
  jwks_uri: `${issuer}/keys`,
  device_authorization_endpoint: `${issuer}/device/code`,
  response_types_supported: ['code'],
  response_modes_supported: ['query'],
  grant_types_supported: ['authorization_code', 'refresh_token', DEVICE_GRANT],
  subject_types_supported: ['public'],
  id_token_signing_alg_values_supported: ['RS256'],
  code_challenge_methods_supported: ['S256'],
  scopes_supported: SCOPES,
  token_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post', 'none'],
  claims_supported:
    'iss sub aud exp iat auth_time nonce email email_verified name preferred_username'.split(' '),
})

/** The page the client asks for, or the answer it sends. */
const interact = async (ctx: Context, request: Request, id: string, address: string) => {
  const interaction = ctx.interactions.get(id)
  if (!interaction) return json({ ok: false, error: 'This sign-in has expired. Start again.' }, 404)
  if (request.method !== 'POST') return json(await page(ctx, interaction))
  // A form posts from any site without a preflight, and CORS does not stop it being sent:
  // the answer is taken only from the page the issuer sent the browser to. A browser sends
  // the origin of every post, so one that is not the site's is another site's.
  if (request.headers.get('origin') !== siteOrigin(ctx.config))
    return json({ ok: false, error: 'This answer did not come from the sign-in page.' }, 403)
  if (interaction.page === 'password') return passwordAnswer(ctx, request, interaction, address)
  if (interaction.page === 'device') return deviceAnswer(ctx, request, interaction, address)
  return json({ ok: false, error: 'This page is not answered.' }, 400)
}

export async function route(ctx: Context, request: Request, peer?: Peer): Promise<Response> {
  const url = new URL(request.url)
  const base = ctx.config.basePath
  const notFound = () => new Response('Not found', { status: 404 })
  if (base && url.pathname !== base && !url.pathname.startsWith(`${base}/`)) return notFound()
  const path = url.pathname.slice(base.length) || '/'
  const address = addressOf(ctx.config, request, peer)
  const { method } = request
  if (makes(path)) {
    ctx.byRequest.add(address)
    const wait = ctx.byRequest.wait(address)
    if (wait)
      return json(
        {
          error: 'temporarily_unavailable',
          error_description: 'Too many requests from this address.',
        },
        429,
        { 'Retry-After': String(wait) }
      )
  }
  if (method === 'OPTIONS' && isCORS(path)) {
    const headers = cors(ctx.config, request)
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
  const post = method === 'POST'
  const published = { 'Cache-Control': 'public, max-age=60' }
  if (get && path === '/.well-known/openid-configuration')
    return json(discovery(ctx.issuer), 200, published)
  if (get && path === '/keys') return json(ctx.signer.jwks, 200, published)
  if (get && path === '/auth') return authorize(ctx, url)
  if (get && path.startsWith('/auth/')) {
    let id: string
    try {
      id = decodeURIComponent(path.slice(6))
    } catch {
      return notFound()
    }
    return connector(ctx, url, id)
  }
  if (get && path === '/callback') return callback(ctx, url, address)
  if (post && (path === '/token' || path === '/device/code')) {
    const params = new URLSearchParams(await request.text())
    const client = await authenticate(ctx, request, params)
    if (!client)
      return oauthError('invalid_client', 'The client is not known, or its secret is wrong.', 401)
    return (path === '/token' ? token : deviceCode)(ctx, client, params)
  }
  if (get && path === '/device') return devicePage(ctx, url)
  const handle = /^\/interaction\/([^/]+)$/.exec(path)?.[1]
  if (handle && (get || post)) return interact(ctx, request, handle, address)
  if (get && path === '/healthz') {
    await ctx.storage.ping()
    return new Response('ok')
  }
  return notFound()
}

/**
 * The sign-in: the application asks, the issuer asks the person how they sign in, and when
 * they have, the application gets a code it may exchange for tokens.
 *
 * The issuer draws no page: it says which page is to be shown and what is on it, and the
 * client draws it (src/server/interaction.ts). What is here is the choosing of the way to
 * sign in, and the ending of it.
 */
import type { Identity } from '../identity.ts'
import { random } from '../keys.ts'
import { log } from '../log.ts'
import type { Context } from './context.ts'
import { begin, failure } from './interaction.ts'
import { granted } from './tokens.ts'
import type { AuthRequest } from './types.ts'

/**
 * The choice of connector, or the one connector there is: the address the browser is sent
 * to. With one way to sign in, that is the issuer's own; with several, it is the client's
 * own page, which is told what the choices are.
 */
export const choose = async (ctx: Context, req: AuthRequest): Promise<string> => {
  const client = await ctx.accounts.findClient(req.clientId)
  const connectors = client ? await ctx.accounts.connectorsFor(client) : []
  if (!connectors.length) throw new Error('There is no way to sign in to this application.')
  if (connectors.length === 1) {
    const only = connectors[0]!
    // A password is asked for in the client's own page; an upstream provider is asked for
    // in the provider's.
    if (only.type === 'local')
      return begin(ctx, {
        page: 'password',
        req,
        typed: '',
        invalid: false,
        expires: req.expires,
      })
    return `${ctx.issuer}/auth/${encodeURIComponent(only.id)}?req=${req.id}`
  }
  return begin(ctx, {
    page: 'choose',
    req,
    typed: '',
    invalid: false,
    expires: req.expires,
  })
}

/** The application asks to sign in: everything it says is checked before it is remembered. */
export const authorize = async (ctx: Context, url: URL) => {
  const q = url.searchParams
  if (q.has('req') && !q.has('client_id')) {
    const req = ctx.authRequests.get(q.get('req'))
    if (!req) return failure(ctx, 400, 'Bad Request', 'This sign-in has expired. Start again.')
    try {
      return ctx.respond.redirect(await choose(ctx, req))
    } catch (error) {
      return failure(ctx, 500, 'Internal Server Error', (error as Error).message, req)
    }
  }
  const client = await ctx.accounts.findClient(q.get('client_id'))
  if (!client) return failure(ctx, 400, 'Bad Request', 'The application is not known here.')
  const redirectURI = q.get('redirect_uri') ?? ''
  if (!client.redirectURIs.includes(redirectURI) || !URL.canParse(redirectURI))
    return failure(
      ctx,
      400,
      'Bad Request',
      'The application asked to be answered at an address it has not registered.'
    )
  const state = q.get('state') ?? ''
  const back = (error: string, description: string) => {
    const to = new URL(redirectURI)
    to.searchParams.set('error', error)
    to.searchParams.set('error_description', description)
    if (state) to.searchParams.set('state', state)
    return ctx.respond.redirect(to.href)
  }
  if (q.get('response_type') !== 'code')
    return back('unsupported_response_type', 'Only code is supported.')
  const scopes = (q.get('scope') ?? '').split(' ').filter(Boolean)
  if (!scopes.includes('openid')) return back('invalid_scope', 'The openid scope is required.')
  const challenge = q.get('code_challenge') ?? ''
  if (challenge && q.get('code_challenge_method') !== 'S256')
    return back('invalid_request', 'The code challenge method must be S256.')
  if (!challenge && client.public) return back('invalid_request', 'A public client must use PKCE.')
  const req: AuthRequest = {
    id: random(),
    clientId: client.id,
    redirectURI,
    scopes: granted(scopes),
    state,
    nonce: q.get('nonce') ?? '',
    challenge,
    expires: Date.now() + ctx.expiry.authRequests * 1000,
  }
  ctx.authRequests.set(req.id, req)
  try {
    return ctx.respond.redirect(await choose(ctx, req))
  } catch (error) {
    return failure(ctx, 500, 'Internal Server Error', (error as Error).message, req)
  }
}

/**
 * A person is signed in: the application gets a code, or the device its token. The address
 * the browser is sent to is the application's, or the client's own page for a device.
 */
export const finish = async (
  ctx: Context,
  req: AuthRequest,
  identity: Identity,
  address: string
): Promise<string> => {
  ctx.authRequests.delete(req.id)
  log('signed in', {
    email: identity.email,
    connector: identity.connectorId,
    client: req.clientId,
    device: !!req.device,
    address,
  })
  if (req.device) {
    const device = ctx.devices.get(req.device)
    if (!device || device.identity)
      throw new Error('The device code has expired. Ask for a new one.')
    device.identity = identity
    return begin(ctx, {
      page: 'device-done',
      device,
      typed: '',
      invalid: false,
      expires: device.expires,
    })
  }
  const code = random()
  ctx.codes.set(code, { ...req, identity, expires: Date.now() + 600_000 })
  const to = new URL(req.redirectURI)
  to.searchParams.set('code', code)
  if (req.state) to.searchParams.set('state', req.state)
  return to.href
}

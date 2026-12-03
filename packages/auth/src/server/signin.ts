/**
 * The sign-in: the application asks, the issuer asks the person how they sign in, and when
 * they have, the application gets a code it may exchange for tokens.
 */
import type { ConnectorConfig } from '../config/types.ts'
import type { Identity } from '../identity.ts'
import { random } from '../keys.ts'
import { log } from '../log.ts'
import type { Context } from './context.ts'
import { granted } from './tokens.ts'
import type { AuthRequest } from './types.ts'

/** The choice of connector, or the one connector there is. */
export const choose = async (ctx: Context, req: AuthRequest) => {
  const client = await ctx.accounts.findClient(req.clientId)
  const connectors = client ? await ctx.accounts.connectorsFor(client) : []
  if (!connectors.length)
    return ctx.respond.errorPage(500, 'There is no way to sign in to this application.')
  const link = (c: ConnectorConfig) => `${ctx.base}/auth/${encodeURIComponent(c.id)}?req=${req.id}`
  if (connectors.length === 1) return ctx.respond.redirect(link(connectors[0]!))
  return ctx.pages.page({
    page: 'choose',
    choices: connectors.map((c) => ({ id: c.id, name: c.name, type: c.type, url: link(c) })),
  })
}

/** The application asks to sign in: everything it says is checked before it is remembered. */
export const authorize = async (ctx: Context, url: URL) => {
  const q = url.searchParams
  if (q.has('req') && !q.has('client_id')) {
    const req = ctx.authRequests.get(q.get('req'))
    return req
      ? choose(ctx, req)
      : ctx.respond.errorPage(400, 'This sign-in has expired. Start again.')
  }
  const client = await ctx.accounts.findClient(q.get('client_id'))
  if (!client) return ctx.respond.errorPage(400, 'The application is not known here.')
  const redirectURI = q.get('redirect_uri') ?? ''
  if (!client.redirectURIs.includes(redirectURI) || !URL.canParse(redirectURI))
    return ctx.respond.errorPage(
      400,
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
  return choose(ctx, req)
}

/** A person is signed in: the application gets a code, or the device its token. */
export const finish = async (
  ctx: Context,
  req: AuthRequest,
  identity: Identity,
  address: string
) => {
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
      return ctx.respond.errorPage(400, 'The device code has expired. Ask for a new one.')
    device.identity = identity
    const client = await ctx.accounts.findClient(device.clientId)
    return ctx.pages.page({ page: 'device-done', client: client?.name ?? device.clientId })
  }
  const code = random()
  ctx.codes.set(code, { ...req, identity, expires: Date.now() + 600_000 })
  const to = new URL(req.redirectURI)
  to.searchParams.set('code', code)
  if (req.state) to.searchParams.set('state', req.state)
  return ctx.respond.redirect(to.href)
}

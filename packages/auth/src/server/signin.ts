/**
 * The sign-in: the application asks, the issuer asks the person how they sign in, and when
 * they have, the application gets a code it may exchange for tokens. What is here is the
 * choosing of the way to sign in, and the ending of it.
 */
import type { Identity } from '../identity.ts'
import { random } from '../keys.ts'
import { log } from '../log.ts'
import { connectorsOf, findClient } from './accounts.ts'
import type { Context } from './app.ts'
import { redirect } from './http.ts'
import { back, begin, failure } from './interaction.ts'
import type { AuthRequest } from './state.ts'
import { granted } from './tokens.ts'

/**
 * The choice of connector, or the one connector there is: the address the browser is sent
 * to. A password and the choice are asked for in the client's own page, which is told what
 * the choices are; an only upstream provider is asked for in the provider's.
 */
export const choose = async (ctx: Context, req: AuthRequest): Promise<string> => {
  const connectors = await connectorsOf(ctx, req.clientId)
  const only = connectors[0]
  if (!only) throw new Error('There is no way to sign in to this application.')
  if (connectors.length > 1) return begin(ctx, { page: 'choose', req, expires: req.expires })
  if (only.type === 'local') return begin(ctx, { page: 'password', req, expires: req.expires })
  return `${ctx.issuer}/auth/${encodeURIComponent(only.id)}?req=${req.id}`
}

/** The application asks to sign in: everything it says is checked before it is remembered. */
export const authorize = async (ctx: Context, url: URL) => {
  const q = url.searchParams
  let req = ctx.authRequests.get(q.get('req'))
  if (!q.has('req') || q.has('client_id')) {
    const client = await findClient(ctx, q.get('client_id'))
    if (!client) return failure(ctx, 400, 'The application is not known here.')
    const redirectURI = q.get('redirect_uri') ?? ''
    if (!client.redirectURIs.includes(redirectURI) || !URL.canParse(redirectURI))
      return failure(
        ctx,
        400,
        'The application asked to be answered at an address it has not registered.'
      )
    const state = q.get('state') ?? ''
    const refuse = (error: string, description: string) =>
      redirect(back(redirectURI, state, { error, error_description: description }))
    if (q.get('response_type') !== 'code')
      return refuse('unsupported_response_type', 'Only code is supported.')
    const scopes = (q.get('scope') ?? '').split(' ').filter(Boolean)
    if (!scopes.includes('openid')) return refuse('invalid_scope', 'The openid scope is required.')
    const challenge = q.get('code_challenge') ?? ''
    if (challenge && q.get('code_challenge_method') !== 'S256')
      return refuse('invalid_request', 'The code challenge method must be S256.')
    if (!challenge && client.public)
      return refuse('invalid_request', 'A public client must use PKCE.')
    req = {
      id: random(),
      clientId: client.id,
      redirectURI,
      scopes: granted(scopes),
      state,
      nonce: q.get('nonce') ?? '',
      challenge,
      expires: Date.now() + ctx.expiry.authRequests * 1000,
    }
    if (!ctx.authRequests.set(req.id, req))
      return failure(ctx, 503, 'The issuer is busy. Try again in a moment.')
  }
  // Back from a page to the other ways of signing in: the sign-in is the one remembered.
  if (!req) return failure(ctx, 400, 'This sign-in has expired. Start again.')
  try {
    return redirect(await choose(ctx, req))
  } catch (error) {
    return failure(ctx, 500, (error as Error).message, req)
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
    return begin(ctx, { page: 'device-done', device, expires: device.expires })
  }
  const code = random()
  if (!ctx.codes.set(code, { ...req, identity, expires: Date.now() + 600_000 }))
    throw new Error('The issuer is busy. Try again in a moment.')
  return back(req.redirectURI, req.state, { code })
}

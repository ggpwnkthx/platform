/**
 * The device flow, as libpq asks for it: a device asks for a code, a person types that code
 * in the browser, and the device polls the token endpoint until the person has signed in.
 *
 * The page where the code is typed is the client's own (src/server/interaction.ts): the
 * issuer sends the browser there and is told what was typed.
 */
import type { Client } from '../config/types.ts'
import { random } from '../keys.ts'
import { log } from '../log.ts'
import type { Context } from './context.ts'
import { answer, begin, failed, fields, type Interaction } from './interaction.ts'
import { choose } from './signin.ts'
import { authenticate, granted, issue } from './tokens.ts'
import type { AuthRequest, Peer } from './types.ts'

/** The letters a person's code is made of: none of them look like another. */
const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ'

/** A code a person can type: four letters, a dash, and four more. */
const userCode = (): string => {
  const picks = [...crypto.getRandomValues(new Uint8Array(32))].filter((b) => b < 240).slice(0, 8)
  const chars = picks.map((b) => LETTERS[b % 20]).join('')
  return `${chars.slice(0, 4)}-${chars.slice(4)}`
}

/** The device's request for a code: the code it polls with, and the one a person types. */
export const deviceCode = async (ctx: Context, request: Request) => {
  const params = await ctx.respond.form(request)
  const client = await authenticate(ctx, request, params)
  if (!client)
    return ctx.respond.oauthError(
      request,
      'invalid_client',
      'The client is not known, or its secret is wrong.',
      401
    )
  // libpq asks for no scope unless told to: a database login needs the email.
  const requested = (params.get('scope') ?? '').split(' ').filter(Boolean)
  const scopes = granted(requested.length ? requested : ['openid', 'email'])
  let code: string
  do {
    code = userCode()
  } while (ctx.userCodes.has(code))
  const device = {
    deviceCode: random(32),
    userCode: code,
    clientId: client.id,
    scopes,
    expires: Date.now() + ctx.expiry.deviceRequests * 1000,
  }
  ctx.devices.set(device.deviceCode, device)
  ctx.userCodes.set(code, device.deviceCode)
  return ctx.respond.json(request, {
    device_code: device.deviceCode,
    user_code: code,
    verification_uri: `${ctx.issuer}/device`,
    verification_uri_complete: `${ctx.issuer}/device?user_code=${code}`,
    expires_in: Math.floor(ctx.expiry.deviceRequests),
    interval: 5,
  })
}

/** Where a person types the device's code: the client's own page, with the code in it. */
export const devicePage = async (ctx: Context, url: URL) => {
  const typed = (url.searchParams.get('user_code') ?? '').toUpperCase().replace(/[^A-Z]/g, '')
  const code = typed.length > 4 ? `${typed.slice(0, 4)}-${typed.slice(4)}` : typed
  return ctx.respond.redirect(
    begin(ctx, {
      page: 'device',
      typed: code,
      invalid: false,
      expires: Date.now() + ctx.expiry.deviceRequests * 1000,
    })
  )
}

/** The code a person typed: whether it names a device, and where the browser goes next. */
export const deviceAnswer = async (
  ctx: Context,
  request: Request,
  interaction: Interaction,
  peer?: Peer
) => {
  const address = ctx.respond.addressOf(request, peer)
  const wait = ctx.byAddress.wait(address)
  if (wait) {
    log('device code refused', { address, reason: 'too many failures' })
    const response = answer(
      ctx,
      request,
      interaction,
      false,
      undefined,
      429,
      `Too many failed attempts. Try again in ${Math.ceil(wait / 60)} minute${wait > 60 ? 's' : ''}.`
    )
    response.headers.set('Retry-After', `${wait}`)
    return response
  }
  const body = await fields(request)
  const typed = (body.user_code ?? '').toUpperCase().replace(/[^A-Z]/g, '')
  const code = `${typed.slice(0, 4)}-${typed.slice(4)}`
  const device = ctx.devices.get(ctx.userCodes.get(code) ?? null)
  if (!device || device.identity) {
    ctx.byAddress.add(address)
    log('device code refused', { address, reason: device ? 'already used' : 'no such code' })
    interaction.typed = code
    interaction.invalid = true
    return answer(ctx, request, interaction, false)
  }
  // The code is right: the person signs in, and the device is signed in with them.
  const req: AuthRequest = {
    id: random(),
    clientId: device.clientId,
    redirectURI: '',
    scopes: device.scopes,
    state: '',
    nonce: '',
    challenge: '',
    device: device.deviceCode,
    expires: device.expires,
  }
  ctx.authRequests.set(req.id, req)
  try {
    return answer(ctx, request, interaction, true, await choose(ctx, req))
  } catch (error) {
    return failed(ctx, request, interaction, 500, 'Internal Server Error', (error as Error).message)
  }
}

/** The device code: what a terminal polls for, until the person has signed in. */
export const deviceGrant = async (
  ctx: Context,
  request: Request,
  client: Client,
  params: URLSearchParams
) => {
  const key = params.get('device_code')
  const device = ctx.devices.peek(key)
  if (!device || device.clientId !== client.id)
    return ctx.respond.oauthError(request, 'invalid_grant', 'The device code is not valid.')
  if (device.expires <= Date.now())
    return ctx.respond.oauthError(request, 'expired_token', 'The device code has expired.')
  if (!device.identity)
    return ctx.respond.oauthError(
      request,
      'authorization_pending',
      'The person has not signed in yet.'
    )
  ctx.devices.delete(device.deviceCode)
  ctx.userCodes.delete(device.userCode)
  return issue(ctx, request, client, device.scopes, device.identity)
}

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
import type { Context } from './app.ts'
import { json, oauthError, redirect } from './http.ts'
import { answer, begin, failed, fields, limited, type Interaction } from './interaction.ts'
import { choose } from './signin.ts'
import type { AuthRequest } from './state.ts'
import { granted, issue } from './tokens.ts'

/** The letters a person's code is made of: none of them look like another. */
const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ'

/** A code as a person types it: its letters alone, with the dash after the fourth. */
const typedCode = (text: string, whole: boolean) => {
  const typed = text.toUpperCase().replace(/[^A-Z]/g, '')
  return whole || typed.length > 4 ? `${typed.slice(0, 4)}-${typed.slice(4)}` : typed
}

/** The device's request for a code: the code it polls with, and the one a person types. */
export const deviceCode = async (ctx: Context, client: Client, params: URLSearchParams) => {
  // libpq asks for no scope unless told to: a database login needs the email.
  const requested = (params.get('scope') ?? '').split(' ').filter(Boolean)
  let userCode: string
  do {
    const picks = [...crypto.getRandomValues(new Uint8Array(32))].filter((b) => b < 240)
    userCode = typedCode(
      picks
        .slice(0, 8)
        .map((b) => LETTERS[b % 20])
        .join(''),
      true
    )
  } while (ctx.userCodes.has(userCode))
  const device = {
    deviceCode: random(32),
    userCode,
    clientId: client.id,
    scopes: granted(requested.length ? requested : ['openid', 'email']),
    expires: Date.now() + ctx.expiry.deviceRequests * 1000,
  }
  if (!ctx.devices.set(device.deviceCode, device))
    return oauthError('temporarily_unavailable', 'The issuer is busy. Try again in a moment.', 503)
  ctx.userCodes.set(userCode, device.deviceCode)
  return json({
    device_code: device.deviceCode,
    user_code: userCode,
    verification_uri: `${ctx.issuer}/device`,
    verification_uri_complete: `${ctx.issuer}/device?user_code=${userCode}`,
    expires_in: Math.floor(ctx.expiry.deviceRequests),
    interval: 5,
  })
}

/** Where a person types the device's code: the client's own page, with the code in it. */
export const devicePage = (ctx: Context, url: URL) => {
  const typed = typedCode(url.searchParams.get('user_code') ?? '', false)
  const expires = Date.now() + ctx.expiry.deviceRequests * 1000
  return redirect(begin(ctx, { page: 'device', typed, expires }))
}

/** The code a person typed: whether it names a device, and where the browser goes next. */
export const deviceAnswer = async (
  ctx: Context,
  request: Request,
  interaction: Interaction,
  address: string
) => {
  const refused = (reason: string) => log('device code refused', { address, reason })
  const wait = ctx.byAddress.wait(address)
  if (wait) {
    refused('too many failures')
    return limited(ctx, request, interaction, wait)
  }
  const code = typedCode((await fields(request)).user_code ?? '', true)
  const device = ctx.devices.get(ctx.userCodes.get(code) ?? null)
  if (!device || device.identity) {
    ctx.byAddress.add(address)
    refused(device ? 'already used' : 'no such code')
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
  if (!ctx.authRequests.set(req.id, req))
    return failed(ctx, request, interaction, 503, 'The issuer is busy. Try again in a moment.')
  try {
    return answer(ctx, request, interaction, true, await choose(ctx, req))
  } catch (error) {
    return failed(ctx, request, interaction, 500, (error as Error).message)
  }
}

/** The device code: what a terminal polls for, until the person has signed in. */
export const deviceGrant = (ctx: Context, client: Client, params: URLSearchParams) => {
  const device = ctx.devices.peek(params.get('device_code'))
  if (!device || device.clientId !== client.id)
    return oauthError('invalid_grant', 'The device code is not valid.')
  if (device.expires <= Date.now())
    return oauthError('expired_token', 'The device code has expired.')
  if (!device.identity)
    return oauthError('authorization_pending', 'The person has not signed in yet.')
  ctx.devices.delete(device.deviceCode)
  ctx.userCodes.delete(device.userCode)
  return issue(ctx, client, device.scopes, device.identity)
}

/**
 * The token endpoint: the grants the issuer honours. An authorization code, a refresh
 * token, and a device code.
 */
import type { Client } from '../config/types.ts'
import { hash, same } from '../keys.ts'
import { log } from '../log.ts'
import type { Context } from './context.ts'
import { authenticate, DEVICE_GRANT, issue, mintRefresh } from './tokens.ts'

/** The code a sign-in ended with, exchanged for the tokens of the person who signed in. */
const authorizationCode = async (
  ctx: Context,
  request: Request,
  client: Client,
  params: URLSearchParams
) => {
  const key = params.get('code')
  const code = ctx.codes.get(key)
  if (key) ctx.codes.delete(key)
  if (!code || code.clientId !== client.id)
    return ctx.respond.oauthError(request, 'invalid_grant', 'The code is not valid.')
  if (params.get('redirect_uri') !== code.redirectURI)
    return ctx.respond.oauthError(
      request,
      'invalid_grant',
      'The redirect_uri is not the one the code was issued for.'
    )
  const verifier = params.get('code_verifier') ?? ''
  if (code.challenge || verifier) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
    if (!verifier || !same(Buffer.from(digest).toString('base64url'), code.challenge))
      return ctx.respond.oauthError(
        request,
        'invalid_grant',
        'The code_verifier does not match the code challenge.'
      )
  }
  return issue(
    ctx,
    request,
    client,
    code.scopes,
    code.identity,
    code.nonce,
    await mintRefresh(ctx, client, code.scopes, code.identity)
  )
}

/** The refresh token, renewed: the person is signed in again without their connector. */
const refreshToken = async (
  ctx: Context,
  request: Request,
  client: Client,
  params: URLSearchParams
) => {
  const presented = params.get('refresh_token') ?? ''
  const found = presented ? await ctx.storage.refresh.get(await hash(presented)) : undefined
  if (!found || found.clientId !== client.id)
    return ctx.respond.oauthError(request, 'invalid_grant', 'The refresh token is not valid.')
  if (found.used) {
    // The token was used already, so a copy of it is in use: the chain it belongs to
    // ends, and the person signs in again.
    await ctx.storage.refresh.revoke(found.family)
    log('refresh token reused', { email: found.identity.email, client: found.clientId })
    return ctx.respond.oauthError(
      request,
      'invalid_grant',
      'The refresh token has already been used.'
    )
  }
  if (found.expires <= Date.now())
    return ctx.respond.oauthError(request, 'invalid_grant', 'The refresh token has expired.')
  // A token is good once: it is used, and another one takes its place.
  await ctx.storage.refresh.use(found.id)
  const refresh = await mintRefresh(ctx, client, found.scopes, found.identity, found.family)
  return issue(ctx, request, client, found.scopes, found.identity, '', refresh)
}

/** The device code: what a terminal polls for, until the person has signed in. */
const deviceCode = async (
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

export const token = async (ctx: Context, request: Request) => {
  const params = await ctx.respond.form(request)
  const client = await authenticate(ctx, request, params)
  if (!client)
    return ctx.respond.oauthError(
      request,
      'invalid_client',
      'The client is not known, or its secret is wrong.',
      401
    )
  const grant = params.get('grant_type')
  if (grant === 'authorization_code') return authorizationCode(ctx, request, client, params)
  if (grant === 'refresh_token') return refreshToken(ctx, request, client, params)
  if (grant === DEVICE_GRANT) return deviceCode(ctx, request, client, params)
  return ctx.respond.oauthError(
    request,
    'unsupported_grant_type',
    'Only authorization_code, refresh_token and device_code are supported.'
  )
}

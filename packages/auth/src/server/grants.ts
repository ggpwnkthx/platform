/**
 * The token endpoint: the grants the issuer honours. An authorization code, a refresh
 * token, and a device code.
 */
import type { Client } from '../config/types.ts'
import { hash, same } from '../keys.ts'
import { log } from '../log.ts'
import type { Context } from './app.ts'
import { deviceGrant } from './device.ts'
import { oauthError } from './http.ts'
import { DEVICE_GRANT, issue, mintRefresh } from './tokens.ts'

const invalid = (description: string) => oauthError('invalid_grant', description)

/** The code a sign-in ended with, exchanged for the tokens of the person who signed in. */
const authorizationCode = async (ctx: Context, client: Client, params: URLSearchParams) => {
  const key = params.get('code')
  const code = ctx.codes.get(key)
  if (key) ctx.codes.delete(key)
  if (!code || code.clientId !== client.id) return invalid('The code is not valid.')
  if (params.get('redirect_uri') !== code.redirectURI)
    return invalid('The redirect_uri is not the one the code was issued for.')
  const verifier = params.get('code_verifier') ?? ''
  // A code issued with a challenge is exchanged with that challenge's verifier, and only
  // with it. A code issued without one needs none: a verifier sent with it is ignored, as
  // RFC 7636 says, rather than refused, so a client that always sends one still works.
  if (code.challenge && !(verifier && same(await hash(verifier), code.challenge)))
    return invalid('The code_verifier does not match the code challenge.')
  const refresh = await mintRefresh(ctx, client, code.scopes, code.identity)
  return issue(ctx, client, code.scopes, code.identity, code.nonce, refresh)
}

/** The refresh token, renewed: the person is signed in again without their connector. */
const refreshToken = async (ctx: Context, client: Client, params: URLSearchParams) => {
  const presented = params.get('refresh_token') ?? ''
  const found = presented ? await ctx.storage.refresh.get(await hash(presented)) : undefined
  if (!found || found.clientId !== client.id) return invalid('The refresh token is not valid.')
  // A token that is used already, or that another use got to first, has a copy of it in use:
  // the chain it belongs to ends, and the person signs in again.
  const reused = async () => {
    await ctx.storage.refresh.revoke(found.family)
    log('refresh token reused', { email: found.identity.email, client: found.clientId })
  }
  if (found.used) {
    await reused()
    return invalid('The refresh token has already been used.')
  }
  if (found.expires <= Date.now()) return invalid('The refresh token has expired.')
  // A token is good once, and one statement says whether this use is the one: two uses of
  // one token, at the same time, are not both answered with a new one. The one that is not
  // ends the chain, as a copy would.
  if (!(await ctx.storage.refresh.use(found.id))) {
    await reused()
    return invalid('The refresh token has already been used.')
  }
  // It is used, and another one takes its place.
  const refresh = await mintRefresh(ctx, client, found.scopes, found.identity, found.family)
  return issue(ctx, client, found.scopes, found.identity, '', refresh)
}

export const token = async (ctx: Context, client: Client, params: URLSearchParams) => {
  const grant = params.get('grant_type')
  if (grant === 'authorization_code') return authorizationCode(ctx, client, params)
  if (grant === 'refresh_token') return refreshToken(ctx, client, params)
  if (grant === DEVICE_GRANT) return deviceGrant(ctx, client, params)
  return oauthError(
    'unsupported_grant_type',
    'Only authorization_code, refresh_token and device_code are supported.'
  )
}

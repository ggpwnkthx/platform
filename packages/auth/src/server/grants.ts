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

/**
 * How long after its use a token may be presented again. A renewal whose answer was lost on
 * its way back, and a second tab holding the token the first one just used, are both the
 * person's own: each is answered with a token of its own. It is a window, not a licence — the
 * used token is forgotten as it is answered, so it cannot be presented a third time.
 */
const GRACE = 15_000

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
  const used = found.used !== 0
  // A token is good once. Presented again long after its use, it was copied: the chain it
  // belongs to ends, and the person signs in again.
  if (used && Date.now() - found.used > GRACE) {
    await ctx.storage.refresh.revoke(found.family)
    log('refresh token reused', { email: found.identity.email, client: found.clientId })
    return invalid('The refresh token has already been used.')
  }
  if (found.expires <= Date.now()) return invalid('The refresh token has expired.')
  // Presented again at once — or another use got there first, which is the same moment — it
  // is the person's own retry: the used token is forgotten, and a new one takes its place.
  if (used || !(await ctx.storage.refresh.use(found.id))) {
    log('refresh token used again at once', { email: found.identity.email, client: found.clientId })
    await ctx.storage.refresh.forget(found.id)
  }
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

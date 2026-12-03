/**
 * The tokens the issuer gives: the code that stands for a sign-in, the tokens that stand for
 * a person, and the refresh token that keeps the person signed in.
 */
import type { Client } from '../config/types.ts'
import { subject, type Identity } from '../identity.ts'
import { hash, random, same } from '../keys.ts'
import { findClient } from './accounts.ts'
import type { Context } from './app.ts'
import { json } from './http.ts'

/** The scopes the issuer knows. */
export const SCOPES = ['openid', 'email', 'profile']

/** The device grant, as libpq asks for it. */
export const DEVICE_GRANT = 'urn:ietf:params:oauth:grant-type:device_code'

/** The scopes that are asked for, and those that are given. */
export const granted = (requested: string[]) => SCOPES.filter((s) => requested.includes(s))

/**
 * A refresh token for the person: opaque, random, and kept by its hash alone. With it the
 * token may be renewed without asking the person's connector again, which is what keeps a
 * reader signed in while they work.
 *
 * Every token of a chain carries the hash of the token it began with, so that a copied
 * token ends its own chain alone.
 */
export const mintRefresh = async (
  ctx: Context,
  client: Client,
  scopes: string[],
  identity: Identity,
  family?: string
) => {
  const token = random(32)
  const id = await hash(token)
  const now = Date.now()
  await ctx.storage.refresh.add({
    id,
    clientId: client.id,
    family: family ?? id,
    identity,
    scopes,
    created: now,
    expires: now + ctx.expiry.refreshTokens * 1000,
    used: 0,
  })
  return token
}

/** The tokens for a person: the access token, and the ID token when it is asked for. */
export const issue = async (
  ctx: Context,
  client: Client,
  scopes: string[],
  identity: Identity,
  nonce = '',
  refresh?: string
) => {
  const now = Math.floor(Date.now() / 1000)
  const claims: Record<string, unknown> = {
    iss: ctx.issuer,
    sub: subject(identity),
    aud: client.id,
    exp: now + Math.floor(ctx.expiry.idTokens),
    iat: now,
  }
  if (scopes.includes('email'))
    Object.assign(claims, { email: identity.email, email_verified: identity.emailVerified })
  if (scopes.includes('profile')) {
    claims.name = identity.name || identity.username
    if (identity.preferredUsername) claims.preferred_username = identity.preferredUsername
  }
  const body: Record<string, unknown> = {
    // A JWT, as PostgreSQL's validator reads it: it carries the same claims as the ID token.
    access_token: await ctx.signer.sign({ ...claims, scope: scopes.join(' ') }),
    token_type: 'bearer',
    expires_in: Math.floor(ctx.expiry.idTokens),
    scope: scopes.join(' '),
  }
  if (scopes.includes('openid'))
    body.id_token = await ctx.signer.sign({
      ...claims,
      auth_time: identity.authTime,
      ...(nonce ? { nonce } : {}),
    })
  // The refresh token, with the token it may renew: the reader's session goes on.
  if (refresh) {
    body.refresh_token = refresh
    body.refresh_expires_in = Math.floor(ctx.expiry.refreshTokens)
  }
  return json(body)
}

/** Who is asking: the client, and the secret it gives, if it has one. */
export const authenticate = async (ctx: Context, request: Request, params: URLSearchParams) => {
  let id = params.get('client_id')
  let secret = params.get('client_secret')
  const header = request.headers.get('authorization')
  if (header && /^basic /i.test(header)) {
    const pair = Buffer.from(header.slice(6).trim(), 'base64').toString()
    const colon = pair.indexOf(':')
    if (colon < 0) return undefined
    try {
      id = decodeURIComponent(pair.slice(0, colon).replace(/\+/g, ' '))
      secret = decodeURIComponent(pair.slice(colon + 1).replace(/\+/g, ' '))
    } catch {
      return undefined
    }
  }
  const client = await findClient(ctx, id)
  if (!client) return undefined
  if (!client.public && !(secret && same(secret, client.secret))) return undefined
  return client
}

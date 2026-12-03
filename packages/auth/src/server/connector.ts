/**
 * The chosen way of signing in: an upstream OpenID Connect provider, or a password.
 */
import { settings } from '../config/connector.ts'
import type { ConnectorConfig } from '../config/types.ts'
import type { Account } from '../identity.ts'
import { log } from '../log.ts'
import { callback as upstreamCallback, start as upstreamStart } from '../oidc/upstream.ts'
import type { Context } from './context.ts'
import { loggable } from './http.ts'
import { answer, begin, failed, failure, fields, type Interaction } from './interaction.ts'
import { finish } from './signin.ts'
import type { AuthRequest, Peer } from './types.ts'

/** A connector's settings, or the answer that says it cannot be used. */
const settingsOf = (ctx: Context, chosen: ConnectorConfig, req?: AuthRequest) => {
  try {
    return settings(chosen, ctx.issuer)
  } catch (error) {
    log('connector misconfigured', { connector: chosen.id, error: `${(error as Error).message}` })
    return failure(
      ctx,
      500,
      'Internal Server Error',
      `${chosen.name} is not configured correctly.`,
      req
    )
  }
}

/**
 * The password the client sent: whether it is the account's, and where the browser goes
 * next. A wrong password is not an error but a page: the form again, with what was typed,
 * and the words that say it did not match.
 */
export const passwordAnswer = async (
  ctx: Context,
  request: Request,
  interaction: Interaction,
  peer?: Peer
) => {
  const req = interaction.req
  if (!req) return ctx.respond.json(request, { ok: false }, 400)
  const address = ctx.respond.addressOf(request, peer)
  const body = await fields(request)
  const login = (body.login ?? '').trim()
  const accountKey = login.toLowerCase()
  // Checked before the password is, so a limited guess costs nothing and learns nothing.
  const wait = Math.max(ctx.byAddress.wait(address), ctx.byAccount.wait(accountKey))
  if (wait) {
    log('sign-in refused', { account: loggable(login), address, reason: 'too many failures' })
    // The page is the page still: another address may sign in with it.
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
  const account = login ? await ctx.accounts.findAccount(login) : undefined
  // A hash that is not bcrypt, written by hand into storage, fails like a wrong password.
  const valid = await Bun.password
    .verify(body.password ?? '', account?.hash ?? (await ctx.decoy))
    .catch(() => false)
  if (!account || !valid) {
    ctx.byAddress.add(address)
    if (login) ctx.byAccount.add(accountKey)
    log('sign-in refused', {
      account: loggable(login),
      address,
      reason: account ? 'wrong password' : 'no such account',
    })
    interaction.typed = login
    interaction.invalid = true
    return answer(ctx, request, interaction, false)
  }
  interaction.invalid = false
  try {
    return answer(
      ctx,
      request,
      interaction,
      true,
      await finish(ctx, req, identityOf(account), address)
    )
  } catch (error) {
    return failed(ctx, request, interaction, 400, 'Bad Request', (error as Error).message)
  }
}

/** The identity the account is worth, as the token carries it. */
const identityOf = (account: Account) => ({
  connectorId: 'local',
  userId: account.userID,
  username: account.username,
  preferredUsername: account.username,
  name: account.name,
  email: account.email,
  emailVerified: account.emailVerified,
  authTime: Math.floor(Date.now() / 1000),
})

/** The chosen way of signing in: an upstream provider, or a password. */
export const connector = async (ctx: Context, url: URL, id: string) => {
  const req = ctx.authRequests.get(url.searchParams.get('req'))
  if (!req) return failure(ctx, 400, 'Bad Request', 'This sign-in has expired. Start again.')
  const client = await ctx.accounts.findClient(req.clientId)
  const connectors = client ? await ctx.accounts.connectorsFor(client) : []
  const chosen = connectors.find((c) => c.id === id)
  if (!chosen)
    return failure(ctx, 404, 'Not Found', `There is no way to sign in called ${id}.`, req)
  if (chosen.type === 'oidc') {
    const upstream = settingsOf(ctx, chosen, req)
    if (upstream instanceof Response) return upstream
    try {
      const { url: to, pending } = await upstreamStart(upstream, req.id)
      req.upstream = { connector: chosen.id, ...pending }
      return ctx.respond.redirect(to)
    } catch (error) {
      log('upstream sign-in failed', {
        connector: chosen.id,
        error: `${(error as Error).message}`,
      })
      return failure(
        ctx,
        502,
        'Bad Gateway',
        `${chosen.name} cannot be reached: ${(error as Error).message}`,
        req
      )
    }
  }
  // The password page: the client's own page draws it, and answers it.
  return ctx.respond.redirect(
    begin(ctx, {
      page: 'password',
      req,
      typed: '',
      invalid: false,
      expires: req.expires,
    })
  )
}

/** The upstream provider's answer: the person comes back with a code, or with a refusal. */
export const callback = async (ctx: Context, request: Request, url: URL, peer?: Peer) => {
  const q = url.searchParams
  const req = ctx.authRequests.get(q.get('state'))
  if (!req?.upstream)
    return failure(ctx, 400, 'Bad Request', 'This sign-in has expired. Start again.')
  const client = await ctx.accounts.findClient(req.clientId)
  const chosen = (client ? await ctx.accounts.connectorsFor(client) : []).find(
    (c) => c.id === req.upstream!.connector
  )
  if (!chosen)
    return failure(ctx, 400, 'Bad Request', 'The way this sign-in began is no longer offered.', req)
  if (q.has('error'))
    return failure(
      ctx,
      400,
      'Bad Request',
      `${chosen.name} refused the sign-in: ${q.get('error_description') || q.get('error')}`,
      req
    )
  const upstream = settingsOf(ctx, chosen, req)
  if (upstream instanceof Response) return upstream
  try {
    const identity = await upstreamCallback(upstream, chosen.id, url, req.upstream)
    return ctx.respond.redirect(
      await finish(ctx, req, identity, ctx.respond.addressOf(request, peer))
    )
  } catch (error) {
    log('upstream sign-in failed', {
      connector: chosen.id,
      address: ctx.respond.addressOf(request, peer),
      error: `${(error as Error).message}`,
    })
    return failure(
      ctx,
      502,
      'Bad Gateway',
      `The sign-in with ${chosen.name} failed: ${(error as Error).message}.`,
      req
    )
  }
}

/**
 * The chosen way of signing in: an upstream OpenID Connect provider, or a password.
 */
import { settings } from '../config/connector.ts'
import type { ConnectorConfig } from '../config/types.ts'
import { log } from '../log.ts'
import { finish as upstreamFinish, start as upstreamStart } from '../oidc/flow.ts'
import type { Context } from './context.ts'
import { loggable } from './http.ts'
import { finish } from './signin.ts'
import type { AuthRequest, Peer } from './types.ts'

/** A connector's settings, or the error page that says it cannot be used. */
const settingsOf = (ctx: Context, chosen: ConnectorConfig) => {
  try {
    return settings(chosen, ctx.issuer)
  } catch (error) {
    log('connector misconfigured', { connector: chosen.id, error: `${(error as Error).message}` })
    return ctx.respond.errorPage(500, `${chosen.name} is not configured correctly.`)
  }
}

/** The password form: what was typed before, and whether it did not match. */
export const passwordPage = (
  ctx: Context,
  req: AuthRequest,
  connectors: ConnectorConfig[],
  username: string,
  invalid: boolean
) =>
  ctx.pages.page({
    page: 'password',
    action: `${ctx.base}/auth/local?req=${req.id}`,
    back: connectors.length > 1 ? `${ctx.base}/auth?req=${req.id}` : '',
    username,
    invalid,
  })

/** The sign-in with a password: the account, its password, and what they are worth. */
export const password = async (
  ctx: Context,
  request: Request,
  req: AuthRequest,
  connectors: ConnectorConfig[],
  address: string
) => {
  const page = (username: string, invalid: boolean) =>
    passwordPage(ctx, req, connectors, username, invalid)
  const params = await ctx.respond.form(request)
  const login = (params.get('login') ?? '').trim()
  const accountKey = login.toLowerCase()
  // Checked before the password is, so a limited guess costs nothing and learns nothing.
  const wait = Math.max(ctx.byAddress.wait(address), ctx.byAccount.wait(accountKey))
  if (wait) {
    log('sign-in refused', { account: loggable(login), address, reason: 'too many failures' })
    return ctx.respond.tooMany(wait)
  }
  const account = login ? await ctx.accounts.findAccount(login) : undefined
  // A hash that is not bcrypt, written by hand into storage, fails like a wrong password.
  const valid = await Bun.password
    .verify(params.get('password') ?? '', account?.hash ?? (await ctx.decoy))
    .catch(() => false)
  if (!account || !valid) {
    ctx.byAddress.add(address)
    if (login) ctx.byAccount.add(accountKey)
    log('sign-in refused', {
      account: loggable(login),
      address,
      reason: account ? 'wrong password' : 'no such account',
    })
    return page(login, true)
  }
  return finish(
    ctx,
    req,
    {
      connectorId: 'local',
      userId: account.userID,
      username: account.username,
      preferredUsername: account.username,
      name: account.name,
      email: account.email,
      emailVerified: account.emailVerified,
      authTime: Math.floor(Date.now() / 1000),
    },
    address
  )
}

/** The chosen way of signing in: an upstream provider, or a password. */
export const connector = async (
  ctx: Context,
  request: Request,
  url: URL,
  id: string,
  peer?: Peer
) => {
  const req = ctx.authRequests.get(url.searchParams.get('req'))
  if (!req) return ctx.respond.errorPage(400, 'This sign-in has expired. Start again.')
  const client = await ctx.accounts.findClient(req.clientId)
  const connectors = client ? await ctx.accounts.connectorsFor(client) : []
  const chosen = connectors.find((c) => c.id === id)
  if (!chosen) return ctx.respond.errorPage(404, `There is no way to sign in called ${id}.`)
  if (chosen.type === 'oidc') {
    const upstream = settingsOf(ctx, chosen)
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
      return ctx.respond.errorPage(
        502,
        `${chosen.name} cannot be reached: ${(error as Error).message}`
      )
    }
  }
  if (request.method !== 'POST') return passwordPage(ctx, req, connectors, '', false)
  return password(ctx, request, req, connectors, ctx.respond.addressOf(request, peer))
}

/** The upstream provider's answer: the person comes back with a code, or with a refusal. */
export const callback = async (ctx: Context, request: Request, url: URL, peer?: Peer) => {
  const q = url.searchParams
  const req = ctx.authRequests.get(q.get('state'))
  if (!req?.upstream) return ctx.respond.errorPage(400, 'This sign-in has expired. Start again.')
  const client = await ctx.accounts.findClient(req.clientId)
  const chosen = (client ? await ctx.accounts.connectorsFor(client) : []).find(
    (c) => c.id === req.upstream!.connector
  )
  if (!chosen) return ctx.respond.errorPage(400, 'The way this sign-in began is no longer offered.')
  if (q.has('error'))
    return ctx.respond.errorPage(
      400,
      `${chosen.name} refused the sign-in: ${q.get('error_description') || q.get('error')}`
    )
  const upstream = settingsOf(ctx, chosen)
  if (upstream instanceof Response) return upstream
  try {
    const identity = await upstreamFinish(upstream, chosen.id, q.get('code') ?? '', req.upstream)
    return finish(ctx, req, identity, ctx.respond.addressOf(request, peer))
  } catch (error) {
    log('upstream sign-in failed', {
      connector: chosen.id,
      address: ctx.respond.addressOf(request, peer),
      error: `${(error as Error).message}`,
    })
    return ctx.respond.errorPage(
      502,
      `The sign-in with ${chosen.name} failed: ${(error as Error).message}.`
    )
  }
}

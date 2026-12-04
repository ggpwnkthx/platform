/**
 * The chosen way of signing in: an upstream OpenID Connect provider, or a password.
 */
import { settings } from '../config/connector.ts'
import type { ConnectorConfig } from '../config/types.ts'
import { log } from '../log.ts'
import { callback as upstreamCallback, start as upstreamStart } from '../oidc/upstream.ts'
import { connectorsOf, findAccount } from './accounts.ts'
import type { Context } from './app.ts'
import { loggable, redirect } from './http.ts'
import { answer, begin, failed, failure, fields, limited, type Interaction } from './interaction.ts'
import { finish } from './signin.ts'
import type { AuthRequest } from './state.ts'

/**
 * The password the client sent: whether it is the account's, and where the browser goes
 * next. A wrong password is not an error but a page: the form again, with what was typed,
 * and the words that say it did not match.
 */
export const passwordAnswer = async (
  ctx: Context,
  request: Request,
  interaction: Interaction,
  address: string
) => {
  const req = interaction.req!
  const body = await fields(request)
  const login = (body.login ?? '').trim()
  const accountKey = login.toLowerCase()
  // One account, from one address: what an attacker guesses at is counted against the
  // address they guess from, so the person who owns the account is never kept out of it.
  const loginKey = `${accountKey}\0${address}`
  const refused = (reason: string) =>
    log('sign-in refused', { account: loggable(login), address, reason })
  // Checked before the password is, so a limited guess costs nothing and learns nothing.
  const wait = Math.max(ctx.byAddress.wait(address), ctx.byLogin.wait(loginKey))
  if (wait) {
    refused('too many failures')
    return limited(ctx, request, interaction, wait)
  }
  const account = login ? await findAccount(ctx, login) : undefined
  // A hash that is not bcrypt, written by hand into storage, fails like a wrong password.
  const valid = await Bun.password
    .verify(body.password ?? '', account?.hash ?? (await ctx.decoy))
    .catch(() => false)
  interaction.invalid = !account || !valid
  if (!account || !valid) {
    ctx.byAddress.add(address)
    if (login) ctx.byLogin.add(loginKey)
    refused(account ? 'wrong password' : 'no such account')
    interaction.typed = login
    return answer(ctx, request, interaction, false)
  }
  // The identity the account is worth, as the token carries it.
  const identity = {
    connectorId: 'local',
    userId: account.userID,
    username: account.username,
    preferredUsername: account.username,
    name: account.name,
    email: account.email,
    emailVerified: account.emailVerified,
    authTime: Math.floor(Date.now() / 1000),
  }
  try {
    return answer(ctx, request, interaction, true, await finish(ctx, req, identity, address))
  } catch (error) {
    return failed(ctx, request, interaction, 400, (error as Error).message)
  }
}

/** A step of a sign-in with a provider: what goes wrong in it is logged, and told. */
const attempt = async (
  ctx: Context,
  req: AuthRequest,
  chosen: ConnectorConfig,
  told: (reason: string) => string,
  step: (upstream: ReturnType<typeof settings>) => Promise<string>,
  address?: string
) => {
  let upstream: ReturnType<typeof settings>
  try {
    upstream = settings(chosen, ctx.issuer)
  } catch (error) {
    log('connector misconfigured', { connector: chosen.id, error: (error as Error).message })
    return failure(ctx, 500, `${chosen.name} is not configured correctly.`, req)
  }
  try {
    return redirect(await step(upstream))
  } catch (error) {
    const { message } = error as Error
    log('upstream sign-in failed', { connector: chosen.id, address, error: message })
    return failure(ctx, 502, told(message), req)
  }
}

/** The chosen way of signing in: an upstream provider, or a password. */
export const connector = async (ctx: Context, url: URL, id: string) => {
  const req = ctx.authRequests.get(url.searchParams.get('req'))
  if (!req) return failure(ctx, 400, 'This sign-in has expired. Start again.')
  const chosen = (await connectorsOf(ctx, req.clientId)).find((c) => c.id === id)
  if (!chosen) return failure(ctx, 404, `There is no way to sign in called ${id}.`, req)
  // The password page: the client's own page draws it, and answers it.
  if (chosen.type !== 'oidc')
    return redirect(begin(ctx, { page: 'password', req, expires: req.expires }))
  const unreachable = (reason: string) => `${chosen.name} cannot be reached: ${reason}`
  return attempt(ctx, req, chosen, unreachable, async (upstream) => {
    const { url: to, pending } = await upstreamStart(upstream, req.id)
    req.upstream = { connector: chosen.id, ...pending }
    return to
  })
}

/** The upstream provider's answer: the person comes back with a code, or with a refusal. */
export const callback = async (ctx: Context, url: URL, address: string) => {
  const q = url.searchParams
  const req = ctx.authRequests.get(q.get('state'))
  const pending = req?.upstream
  if (!req || !pending) return failure(ctx, 400, 'This sign-in has expired. Start again.')
  const chosen = (await connectorsOf(ctx, req.clientId)).find((c) => c.id === pending.connector)
  if (!chosen) return failure(ctx, 400, 'The way this sign-in began is no longer offered.', req)
  const refusal = q.get('error_description') || q.get('error')
  if (q.has('error'))
    return failure(ctx, 400, `${chosen.name} refused the sign-in: ${refusal}`, req)
  const told = (reason: string) => `The sign-in with ${chosen.name} failed: ${reason}.`
  const signIn = async (upstream: ReturnType<typeof settings>) =>
    finish(ctx, req, await upstreamCallback(upstream, chosen.id, url, pending), address)
  return attempt(ctx, req, chosen, told, signIn, address)
}

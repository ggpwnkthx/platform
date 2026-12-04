/**
 * The interactions: what the browser is to be shown, and what it answers.
 *
 * The issuer draws no page. It says which page is to be shown and what is on it (the
 * pages' contract, src/pages/index.ts), and the client draws it in its own look. An
 * interaction is that saying, kept in memory until it is answered or it ends.
 *
 * The browser is sent to the client's own sign-in page with the interaction's handle, in
 * the address's fragment, so that none of it is in a server's log; the page asks for the
 * state (GET /interaction/{handle}) and answers it (POST /interaction/{handle}). Every
 * address in the state is the issuer's own, in full: the page is drawn at the client's.
 */
import { STATUS_CODES } from 'node:http'
import { random } from '../keys.ts'
import type { Page, PageState } from '../pages/index.ts'
import { connectorsOf, findClient } from './accounts.ts'
import type { Context } from './app.ts'
import { json, redirect } from './http.ts'
import type { AuthRequest, DeviceRequest } from './state.ts'

/** What is to be shown, and what was answered. */
export interface Interaction {
  id: string
  /** The page the client is to draw. */
  page: Page['page']
  /** The sign-in this is about, for the pages of a sign-in. */
  req?: AuthRequest
  /** The device request this is about, for the pages of a device. */
  device?: DeviceRequest
  /** What was typed last, an address or a code, and whether it did not match. */
  typed?: string
  invalid?: boolean
  /** What went wrong, when the page is an error's. */
  error?: ReturnType<typeof problem>
  expires: number
}

/** What went wrong: the HTTP status, its name, and the reason. */
const problem = (status: number, message: string) => ({
  status,
  title: STATUS_CODES[status] ?? '',
  message,
})

/** The client's own sign-in page, with the handle of the interaction to show there. */
const address = (ctx: Context, id: string) =>
  `${ctx.config.frontend.site}${ctx.config.frontend.path}#i=${id}`

/** A new interaction, and the address the browser is sent to. */
export const begin = (ctx: Context, interaction: Omit<Interaction, 'id'>) => {
  const id = random()
  if (!ctx.interactions.set(id, { ...interaction, id }))
    throw new Error('The issuer is busy. Try again in a moment.')
  return address(ctx, id)
}

/** The page, and what is on it. */
export const page = async (ctx: Context, interaction: Interaction): Promise<PageState> => {
  const extra = ctx.config.frontend.extra
  const action = `${ctx.issuer}/interaction/${interaction.id}`
  const { req, device, typed = '', invalid = false } = interaction
  const ways = () => connectorsOf(ctx, req!.clientId)
  switch (interaction.page) {
    case 'choose': {
      const choices = (await ways()).map(({ id, name, type }) => {
        const url = `${ctx.issuer}/auth/${encodeURIComponent(id)}?req=${req!.id}`
        return { id, name, type, url }
      })
      return { page: 'choose', choices, extra }
    }
    case 'password': {
      const back = (await ways()).length > 1 ? `${ctx.issuer}/auth?req=${req!.id}` : ''
      return { page: 'password', action, back, username: typed, invalid, extra }
    }
    case 'device':
      return { page: 'device', action, userCode: typed, invalid, extra }
    case 'device-done': {
      const client = await findClient(ctx, device!.clientId)
      return { page: 'device-done', client: client?.name ?? device!.clientId, extra }
    }
    case 'error':
      return { page: 'error', ...interaction.error!, extra }
  }
}

/**
 * The body of an answer: JSON, or a form, which says the same things. The names are the
 * contract (`login`, `password`, `user_code`), whether they come as JSON or as a form.
 */
export const fields = async (request: Request): Promise<Record<string, string>> => {
  const text = await request.text()
  if (!text) return {}
  try {
    const value = JSON.parse(text) as Record<string, unknown>
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, `${v ?? ''}`]))
  } catch {
    return Object.fromEntries(new URLSearchParams(text))
  }
}

/**
 * The answer the client is given: what it asked, and where the browser goes next. A client
 * that fetches is answered with JSON; a form that posts is sent on, to the address the
 * answer names, or back to the page it came from.
 */
export const answer = (
  ctx: Context,
  request: Request,
  interaction: Interaction,
  ok: boolean,
  to?: string,
  status = 200,
  message?: string
) =>
  (request.headers.get('accept') ?? '').includes('application/json')
    ? json({ ok, redirect: to, message }, status)
    : redirect(to ?? address(ctx, interaction.id))

/**
 * The answer that says the page cannot go on: the page itself becomes the error's, so that
 * the client draws it in its own look, with the reason in it.
 */
export const failed = (
  ctx: Context,
  request: Request,
  interaction: Interaction,
  status: number,
  message: string
) => {
  interaction.page = 'error'
  interaction.error = problem(status, message)
  return answer(ctx, request, interaction, false, undefined, status)
}

/** The answer to an address or an account that has failed too often: how long it waits. */
export const limited = (ctx: Context, request: Request, interaction: Interaction, wait: number) => {
  const message = `Too many failed attempts. Try again in ${Math.ceil(wait / 60)} minute${wait > 60 ? 's' : ''}.`
  // The page is the page still: another address may sign in with it.
  const response = answer(ctx, request, interaction, false, undefined, 429, message)
  response.headers.set('Retry-After', `${wait}`)
  return response
}

/** An application's own address, with what it is told there, and the state it sent. */
export const back = (uri: string, state: string, told: Record<string, string>) => {
  const to = new URL(uri)
  for (const [name, value] of Object.entries(told)) to.searchParams.set(name, value)
  if (state) to.searchParams.set('state', state)
  return to.href
}

/**
 * The issuer's answer to a request that cannot go on: the client is told, in its own page.
 *
 * A client that is known and whose address is registered is told where OAuth says it is
 * told: at its own address, with the error beside it. Any other failure is shown by the
 * client's own sign-in page, which the browser is sent to.
 */
export const failure = (ctx: Context, status: number, message: string, req?: AuthRequest) => {
  if (req?.redirectURI) {
    const error = status >= 500 ? 'server_error' : 'invalid_request'
    return redirect(back(req.redirectURI, req.state, { error, error_description: message }))
  }
  const expires = Date.now() + ctx.expiry.authRequests * 1000
  return redirect(begin(ctx, { page: 'error', error: problem(status, message), expires }))
}

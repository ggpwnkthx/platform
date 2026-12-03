/**
 * The interactions: what the browser is to be shown, and what it answers.
 *
 * The issuer draws no page. It says which page is to be shown and what is on it (the
 * pages' contract, src/pages/index.ts), and the client draws it in its own look. An
 * interaction is that saying, kept in memory until it is answered or it ends.
 *
 * The browser is sent to the client's own sign-in page with the interaction's handle, in
 * the address's fragment, so that none of it is in a server's log; the page asks for the
 * state (GET /interaction/{handle}) and answers it (POST /interaction/{handle}).
 */
import { random } from '../keys.ts'
import type { Context } from './context.ts'
import type { AuthRequest, DeviceRequest } from './types.ts'

/** What is to be shown, and what was answered. */
export interface Interaction {
  id: string
  /** The page the client is to draw. */
  page: 'choose' | 'password' | 'device' | 'device-done' | 'error'
  /** The sign-in this is about, for the pages of a sign-in. */
  req?: AuthRequest
  /** The device request this is about, for the pages of a device. */
  device?: DeviceRequest
  /** What was typed last: an address, or a code. */
  typed: string
  /** Whether what was typed did not match. */
  invalid: boolean
  /** What went wrong, when the page is an error's. */
  error?: { status: number; title: string; message: string }
  expires: number
}

/** The client's own sign-in page, with the handle of the interaction to show there. */
export const address = (ctx: Context, id: string) =>
  `${ctx.config.frontend.site}${ctx.config.frontend.path}#i=${id}`

/** A new interaction, and the address the browser is sent to. */
export const begin = (ctx: Context, interaction: Omit<Interaction, 'id'>) => {
  const id = random()
  ctx.interactions.set(id, { ...interaction, id })
  return address(ctx, id)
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

/** A page that fetches is answered with JSON; a form that posts is answered with a redirect. */
const wantsJSON = (request: Request) =>
  (request.headers.get('accept') ?? '').includes('application/json')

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
  redirect?: string,
  status = 200,
  message?: string
) =>
  wantsJSON(request)
    ? ctx.respond.json(
        request,
        { ok, ...(redirect ? { redirect } : {}), ...(message ? { message } : {}) },
        status
      )
    : ctx.respond.redirect(redirect ?? address(ctx, interaction.id))

/**
 * The answer that says the page cannot go on: the page itself becomes the error's, so that
 * the client draws it in its own look, with the reason in it.
 */
export const failed = (
  ctx: Context,
  request: Request,
  interaction: Interaction,
  status: number,
  title: string,
  message: string
) => {
  interaction.page = 'error'
  interaction.error = { status, title, message }
  return answer(ctx, request, interaction, false, undefined, status)
}

/** The OAuth error a status is told as, when the client is to be told of it. */
const errorCode = (status: number) =>
  status === 429
    ? 'temporarily_unavailable'
    : status >= 500
      ? 'server_error'
      : status === 401
        ? 'access_denied'
        : 'invalid_request'

/**
 * The issuer's answer to a request that cannot go on: the client is told, in its own page.
 *
 * A client that is known and whose address is registered is told where OAuth says it is
 * told: at its own address, with the error beside it. Any other failure is shown by the
 * client's own sign-in page, which the browser is sent to.
 */
export const failure = (
  ctx: Context,
  status: number,
  title: string,
  message: string,
  req?: AuthRequest
) => {
  if (req?.redirectURI) {
    const to = new URL(req.redirectURI)
    to.searchParams.set('error', errorCode(status))
    to.searchParams.set('error_description', message)
    if (req.state) to.searchParams.set('state', req.state)
    return ctx.respond.redirect(to.href)
  }
  return ctx.respond.redirect(
    begin(ctx, {
      page: 'error',
      typed: '',
      invalid: false,
      error: { status, title, message },
      expires: Date.now() + ctx.expiry.authRequests * 1000,
    })
  )
}

/**
 * The interactions, as the client asks about them: the state of the page it is to draw, and
 * the answer it sends back.
 */
import type { Context } from './context.ts'
import { deviceAnswer } from './device.ts'
import { passwordAnswer } from './connector.ts'
import { page } from './interaction-page.ts'
import type { Peer } from './types.ts'

/** The page the client asks for, or the answer it sends. */
export const interact = async (
  ctx: Context,
  request: Request,
  id: string,
  peer?: Peer
): Promise<Response> => {
  const interaction = ctx.interactions.get(id)
  if (!interaction)
    return ctx.respond.json(
      request,
      { ok: false, error: 'This sign-in has expired. Start again.' },
      404
    )
  if (request.method === 'POST') {
    if (interaction.page === 'password') return passwordAnswer(ctx, request, interaction, peer)
    if (interaction.page === 'device') return deviceAnswer(ctx, request, interaction, peer)
    return ctx.respond.json(request, { ok: false, error: 'This page is not answered.' }, 400)
  }
  return ctx.respond.json(request, await page(ctx, interaction), 200)
}

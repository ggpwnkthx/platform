/**
 * The page the client is to draw: what the issuer says about it, in the issuer's words.
 *
 * The state is the pages' contract (src/pages/index.ts), and every address in it is the
 * issuer's own, in full: the page is drawn at the client's address, and the answers go
 * back to the issuer.
 */
import type { Choice, PageState } from '../pages/index.ts'
import type { ConnectorConfig } from '../config/types.ts'
import type { Context } from './context.ts'
import type { Interaction } from './interaction.ts'

/** The ways the client may sign in, as its registration allows them. */
const connectorsOf = async (ctx: Context, interaction: Interaction): Promise<ConnectorConfig[]> => {
  const req = interaction.req
  if (!req) return []
  const client = await ctx.accounts.findClient(req.clientId)
  return client ? await ctx.accounts.connectorsFor(client) : []
}

/** The page, and what is on it. */
export const page = async (ctx: Context, interaction: Interaction): Promise<PageState> => {
  const extra = ctx.config.frontend.extra
  const action = `${ctx.issuer}/interaction/${interaction.id}`
  switch (interaction.page) {
    case 'choose': {
      const connectors = await connectorsOf(ctx, interaction)
      const choices: Choice[] = connectors.map((c) => ({
        id: c.id,
        name: c.name,
        type: c.type,
        url: `${ctx.issuer}/auth/${encodeURIComponent(c.id)}?req=${interaction.req!.id}`,
      }))
      return { page: 'choose', choices, extra }
    }
    case 'password': {
      const connectors = await connectorsOf(ctx, interaction)
      return {
        page: 'password',
        action,
        back: connectors.length > 1 ? `${ctx.issuer}/auth?req=${interaction.req!.id}` : '',
        username: interaction.typed,
        invalid: interaction.invalid,
        extra,
      }
    }
    case 'device':
      return {
        page: 'device',
        action,
        userCode: interaction.typed,
        invalid: interaction.invalid,
        extra,
      }
    case 'device-done': {
      const device = interaction.device
      const client = device ? await ctx.accounts.findClient(device.clientId) : undefined
      return { page: 'device-done', client: client?.name ?? device?.clientId ?? '', extra }
    }
    case 'error':
      return {
        page: 'error',
        status: interaction.error?.status ?? 500,
        title: interaction.error?.title ?? 'Internal Server Error',
        message: interaction.error?.message ?? '',
        extra,
      }
  }
}

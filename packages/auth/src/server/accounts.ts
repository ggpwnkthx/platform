/**
 * Who is signing in: the application that asks, the ways it may sign in, and the account a
 * password belongs to. The configuration's own are read first, then the database's.
 */
import type { Client, ConnectorConfig } from '../config/types.ts'
import type { Account } from '../identity.ts'
import { log } from '../log.ts'
import type { Context } from './app.ts'

export const findClient = async (ctx: Context, id: string | null): Promise<Client | undefined> =>
  id
    ? (ctx.config.staticClients.find((c) => c.id === id) ?? (await ctx.storage.client(id)))
    : undefined

/** The ways a client may sign in, as its registration allows them: none, if it is not known. */
export const connectorsOf = async (ctx: Context, clientId: string): Promise<ConnectorConfig[]> => {
  const client = await findClient(ctx, clientId)
  if (!client) return []
  const all: ConnectorConfig[] = ctx.config.enablePasswordDB
    ? [{ id: 'local', type: 'local', name: 'Email', config: {} }]
    : []
  for (const c of [...ctx.config.connectors, ...(await ctx.storage.connectors())]) {
    if (all.some((a) => a.id === c.id)) continue
    if (c.type === 'oidc') all.push(c)
    else
      log('connector skipped: only oidc connectors are supported', {
        connector: c.id,
        type: c.type,
      })
  }
  const allowed = client.allowedConnectors
  return allowed.length ? all.filter((c) => allowed.includes(c.id)) : all
}

export const findAccount = async (ctx: Context, email: string): Promise<Account | undefined> => {
  const lower = email.toLowerCase()
  const known = ctx.config.staticPasswords.find((p) => p.email === lower)
  return known ? { ...known, emailVerified: true } : ctx.storage.account(lower)
}

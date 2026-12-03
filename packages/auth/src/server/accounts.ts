/**
 * Who is signing in: the application that asks, the ways it may sign in, and the account a
 * password belongs to. The configuration's own are read first, then the database's.
 */
import type { Client, ConnectorConfig, Config, StaticPassword } from '../config/types.ts'
import { log } from '../log.ts'
import type { Storage } from '../storage/store.ts'

export interface Account extends StaticPassword {
  emailVerified: boolean
}

export interface Accounts {
  findClient(id: string | null): Promise<Client | undefined>
  connectorsFor(client: Client): Promise<ConnectorConfig[]>
  findAccount(email: string): Promise<Account | undefined>
}

export function createAccounts(config: Config, storage: Storage): Accounts {
  const findClient = async (id: string | null): Promise<Client | undefined> =>
    id ? (config.staticClients.find((c) => c.id === id) ?? (await storage.client(id))) : undefined

  const connectorsFor = async (client: Client): Promise<ConnectorConfig[]> => {
    const all: ConnectorConfig[] = config.enablePasswordDB
      ? [{ id: 'local', type: 'local', name: 'Email', config: {} }]
      : []
    for (const c of [...config.connectors, ...(await storage.connectors())]) {
      if (all.some((a) => a.id === c.id)) continue
      if (c.type === 'oidc') all.push(c)
      else
        log('connector skipped: only oidc connectors are supported', {
          connector: c.id,
          type: c.type,
        })
    }
    return client.allowedConnectors.length
      ? all.filter((c) => client.allowedConnectors.includes(c.id))
      : all
  }

  const findAccount = async (email: string): Promise<Account | undefined> => {
    const lower = email.toLowerCase()
    const known = config.staticPasswords.find((p) => p.email === lower)
    if (known) return { ...known, emailVerified: true }
    return storage.account(lower)
  }

  return { findClient, connectorsFor, findAccount }
}

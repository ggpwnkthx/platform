/**
 * The issuer: the configuration, the storage and the signer, and the memory of what is in
 * flight. It is made once, when the process starts, and it is closed when it stops.
 */
import type { Config } from '../config/types.ts'
import { loadSigner, random } from '../keys.ts'
import type { Storage } from '../storage/store.ts'
import { createAccounts } from './accounts.ts'
import type { Context } from './context.ts'
import { createResponders } from './http.ts'
import { discovery } from './discovery.ts'
import { log } from '../log.ts'
import { route } from './routes.ts'
import { ACCOUNT_LIMIT, ADDRESS_LIMIT, Expiring, Failures, FAILURE_WINDOW } from './state.ts'
import type { Interaction } from './interaction.ts'
import type { AuthRequest, Code, DeviceRequest, Peer } from './types.ts'

export async function createApp(config: Config, storage: Storage) {
  const signer = await loadSigner(storage)
  const ctx: Context = {
    config,
    storage,
    signer,
    issuer: config.issuer,
    base: config.basePath,
    expiry: config.expiry,
    accounts: createAccounts(config, storage),
    respond: createResponders(config),
    interactions: new Expiring<Interaction>(),
    authRequests: new Expiring<AuthRequest>(),
    codes: new Expiring<Code>(),
    devices: new Expiring<DeviceRequest>(),
    userCodes: new Map<string, string>(),
    byAddress: new Failures(ADDRESS_LIMIT, FAILURE_WINDOW),
    byAccount: new Failures(ACCOUNT_LIMIT, FAILURE_WINDOW),
    // An unknown account is checked against this, so a wrong address takes as long as a
    // wrong password.
    decoy: Bun.password.hash(random(), { algorithm: 'bcrypt', cost: 10 }),
    discovery: discovery(config.issuer),
  }

  const sweeper = setInterval(() => {
    ctx.interactions.sweep()
    ctx.authRequests.sweep()
    ctx.codes.sweep()
    ctx.devices.sweep()
    ctx.byAddress.sweep()
    ctx.byAccount.sweep()
    for (const [userCode, deviceCode] of ctx.userCodes)
      if (!ctx.devices.peek(deviceCode)) ctx.userCodes.delete(userCode)
    // The refresh tokens that have ended, and the used ones a little later.
    void storage.refresh.sweep(Date.now()).catch(() => undefined)
  }, 60_000)
  sweeper.unref()

  return {
    /** Bun.serve's fetch: give it the server, so the peer's address is known. */
    async fetch(request: Request, peer?: Peer): Promise<Response> {
      try {
        return await route(ctx, request, peer)
      } catch (error) {
        log('request failed', {
          path: new URL(request.url).pathname,
          error: `${(error as Error)?.stack ?? error}`,
        })
        return new Response('Internal Server Error', { status: 500 })
      }
    },
    close() {
      clearInterval(sweeper)
    },
  }
}

/**
 * The issuer: the configuration, the storage and the signer, and the memory of what is in
 * flight. It is made once, when the process starts, and it is closed when it stops.
 */
import type { Config } from '../config/types.ts'
import { loadSigner, random } from '../keys.ts'
import { log } from '../log.ts'
import type { Storage } from '../storage/store.ts'
import { cors, type Peer } from './http.ts'
import type { Interaction } from './interaction.ts'
import { route } from './routes.ts'
import {
  ADDRESS_LIMIT,
  Expiring,
  FAILURE_WINDOW,
  LOGIN_LIMIT,
  REQUEST_LIMIT,
  REQUEST_WINDOW,
  Tally,
} from './state.ts'
import type { AuthRequest, Code, DeviceRequest } from './state.ts'

/** Everything the issuer's handlers share. */
const context = async (config: Config, storage: Storage) => ({
  config,
  storage,
  signer: await loadSigner(storage),
  /** The issuer exactly as tokens carry it. */
  issuer: config.issuer,
  /** The lifetimes, in seconds. */
  expiry: config.expiry,
  /** The pages the client is to draw, and what they were answered. */
  interactions: new Expiring<Interaction>(),
  /** The sign-ins in flight, and the codes they have ended with. */
  authRequests: new Expiring<AuthRequest>(),
  codes: new Expiring<Code>(),
  /** The device requests in flight, and the device code each code a person types names. */
  devices: new Expiring<DeviceRequest>(),
  userCodes: new Map<string, string>(),
  /** Failed sign-ins, by address. */
  byAddress: new Tally(ADDRESS_LIMIT, FAILURE_WINDOW),
  /** Failed password sign-ins, by account and the address they came from. */
  byLogin: new Tally(LOGIN_LIMIT, FAILURE_WINDOW),
  /** The requests that make something, by address. */
  byRequest: new Tally(REQUEST_LIMIT, REQUEST_WINDOW),
  /**
   * A hash of a password no account has: an unknown account is checked against it, so a
   * wrong address takes as long as a wrong password.
   */
  decoy: Bun.password.hash(random(), { algorithm: 'bcrypt', cost: 10 }),
})
export type Context = Awaited<ReturnType<typeof context>>

export async function createApp(config: Config, storage: Storage) {
  const ctx = await context(config, storage)
  const swept = [ctx.interactions, ctx.authRequests, ctx.codes, ctx.devices]
  const sweeper = setInterval(() => {
    for (const memory of [...swept, ctx.byAddress, ctx.byLogin, ctx.byRequest]) memory.sweep()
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
        const response = await route(ctx, request, peer)
        // What is said in JSON may be read from the origins the configuration allows.
        if (response.headers.get('content-type')?.startsWith('application/json'))
          for (const [name, value] of Object.entries(cors(config, request)))
            response.headers.set(name, value)
        return response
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

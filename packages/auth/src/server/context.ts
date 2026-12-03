/**
 * Everything the issuer's handlers share: the configuration, the storage, the signer, the
 * pages, and what is in flight. It is made once, when the issuer starts.
 */
import type { Config } from '../config/types.ts'
import type { Signer } from '../keys.ts'
import type { Storage } from '../storage/store.ts'
import type { Accounts } from './accounts.ts'
import type { Responders } from './http.ts'
import type { Interaction } from './interaction.ts'
import type { Expiring, Failures } from './state.ts'
import type { AuthRequest, Code, DeviceRequest } from './types.ts'

export interface Context {
  config: Config
  storage: Storage
  signer: Signer
  /** The pages the client is to draw, and what they were answered. */
  interactions: Expiring<Interaction>
  /** The issuer exactly as tokens carry it. */
  issuer: string
  /** The issuer's path, under which every endpoint is served: '' for none. */
  base: string
  /** The lifetimes, in seconds. */
  expiry: Config['expiry']
  accounts: Accounts
  respond: Responders
  /** The sign-ins in flight. */
  authRequests: Expiring<AuthRequest>
  /** The codes a sign-in has ended with. */
  codes: Expiring<Code>
  /** The device requests in flight. */
  devices: Expiring<DeviceRequest>
  /** The code a person types, and the device code it names. */
  userCodes: Map<string, string>
  /** Failed attempts, by address and by account. */
  byAddress: Failures
  byAccount: Failures
  /**
   * A hash of a password no account has: an unknown account is checked against it, so a
   * wrong address takes as long as a wrong password.
   */
  decoy: Promise<string>
  /** What the issuer publishes about itself: the discovery document. */
  discovery: Record<string, unknown>
}

/**
 * What is in flight while a person signs in: the sign-in itself, the code it ends with, and
 * the device request it may approve. All of them end, and all of them are kept in memory:
 * there is no session, so each sign-in asks the person's connector again.
 */
import type { Identity } from '../identity.ts'
import type { Pending } from '../oidc/upstream.ts'

export interface AuthRequest {
  id: string
  clientId: string
  redirectURI: string
  scopes: string[]
  state: string
  nonce: string
  challenge: string
  /** The device code, when this sign-in approves a device. */
  device?: string
  upstream?: { connector: string } & Pending
  expires: number
}
export interface Code extends AuthRequest {
  identity: Identity
}
export interface DeviceRequest {
  deviceCode: string
  userCode: string
  clientId: string
  scopes: string[]
  identity?: Identity
  expires: number
}

/** What the server knows of the connection: Bun's server, which knows the peer's address. */
export interface Peer {
  requestIP(request: Request): { address: string } | null
}

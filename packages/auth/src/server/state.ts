/**
 * The memory the issuer keeps while a person signs in: what is in flight (the sign-in itself,
 * the code it ends with, and the device request it may approve), and what has gone wrong
 * lately. All of it ends, and all of it is kept in memory: there is no session, so each
 * sign-in asks the person's connector again.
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

/**
 * Entries that are forgotten when they expire, and swept from memory a little later. Anyone
 * may start a sign-in, so there is a ceiling: past it, the oldest entry makes way.
 */
export class Expiring<V extends { expires: number }> {
  private readonly entries = new Map<string, V>()
  constructor(private readonly limit = 100_000) {}
  get(key: string | null): V | undefined {
    const value = key ? this.entries.get(key) : undefined
    return value && value.expires > Date.now() ? value : undefined
  }
  /** Like get, but an entry expired less than ten minutes ago is still returned. */
  peek(key: string | null): V | undefined {
    return key ? this.entries.get(key) : undefined
  }
  set(key: string, value: V) {
    this.entries.set(key, value)
    if (this.entries.size > this.limit) this.entries.delete(this.entries.keys().next().value!)
  }
  delete(key: string) {
    this.entries.delete(key)
  }
  sweep() {
    const before = Date.now() - 600_000
    for (const [key, value] of this.entries) if (value.expires < before) this.entries.delete(key)
  }
}

/**
 * Failed attempts by a key (an address, an account), counted over a window. Past the limit,
 * the key waits until its oldest counted failure leaves the window. A success clears nothing,
 * so an attacker's own account cannot buy more guesses at someone else's.
 */
export class Failures {
  private readonly entries = new Map<string, number[]>()
  constructor(
    readonly limit: number,
    readonly window: number,
    private readonly cap = 100_000
  ) {}
  private recent(key: string, now: number) {
    return (this.entries.get(key) ?? []).filter((t) => t > now - this.window)
  }
  /** Seconds until the key may try again: 0 when it may now. */
  wait(key: string): number {
    const now = Date.now()
    const times = this.recent(key, now)
    return times.length < this.limit ? 0 : Math.ceil((times[0]! + this.window - now) / 1000)
  }
  add(key: string) {
    const now = Date.now()
    const times = [...this.recent(key, now), now].slice(-this.limit)
    this.entries.delete(key)
    this.entries.set(key, times)
    if (this.entries.size > this.cap) this.entries.delete(this.entries.keys().next().value!)
  }
  sweep() {
    const before = Date.now() - this.window
    for (const [key, times] of this.entries)
      if (times[times.length - 1]! <= before) this.entries.delete(key)
  }
}

/** Failed password sign-ins and device codes from one address, in 15 minutes. */
export const ADDRESS_LIMIT = 20
/** Failed password sign-ins at one account, from anywhere, in 15 minutes. */
export const ACCOUNT_LIMIT = 50
export const FAILURE_WINDOW = 15 * 60_000

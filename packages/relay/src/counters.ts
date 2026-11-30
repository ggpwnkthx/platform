/**
 * What the relay keeps while it runs: how many sessions one address, one role, and one
 * backend key hold at once.
 *
 * The counters are here, apart from the relay's own state, because a session takes a slot
 * when it opens and gives it back when it ends, and both happen far from the listener.
 */
export class Counters {
  readonly #addresses = new Map<string, number>()
  readonly #roles = new Map<string, number>()
  readonly #keys = new Set<string>()

  /** The number of sessions one address holds. */
  addressCount(address: string): number {
    return this.#addresses.get(address) ?? 0
  }

  /** Take a slot for an address. */
  takeAddress(address: string): void {
    this.#addresses.set(address, this.addressCount(address) + 1)
  }

  /** Give an address's slot back. */
  releaseAddress(address: string): void {
    const n = this.addressCount(address) - 1
    if (n > 0) this.#addresses.set(address, n)
    else this.#addresses.delete(address)
  }

  /** The number of sessions one role holds. */
  roleCount(role: string): number {
    return this.#roles.get(role) ?? 0
  }

  /** Take a slot for a role. */
  takeRole(role: string): void {
    this.#roles.set(role, this.roleCount(role) + 1)
  }

  /** Give a role's slot back. */
  releaseRole(role: string): void {
    const n = this.roleCount(role) - 1
    if (n > 0) this.#roles.set(role, n)
    else this.#roles.delete(role)
  }

  /** Whether a backend key is one of ours, and so may be cancelled. */
  hasKey(key: string): boolean {
    return this.#keys.has(key)
  }

  /** Remember a backend key, so that a cancellation carrying it is accepted. */
  addKey(key: string): void {
    this.#keys.add(key)
  }

  /** Forget a backend key: its session is over. */
  removeKey(key: string): void {
    this.#keys.delete(key)
  }
}

import type { Held } from './counters.ts'

/**
 * The slot a session holds while it logs in.
 *
 * Anyone may open a session, and one that never answers the challenge holds a slot of the relay
 * for as long as it is allowed to log in, so the sessions that are not signed in yet have a
 * budget of their own. The gate takes a slot before the upgrade, so that a burst of them
 * cannot open more sessions than may be logging in, and the session gives it back once the
 * database has accepted its token, or when it ends — once, whichever comes first.
 */
export class LoginSlot {
  #held = true

  constructor(
    private readonly relay: Held,
    private readonly ip: string
  ) {
    relay.loggingIn.take(ip)
    relay.metrics.loggingIn.set(relay.loggingIn.total)
  }

  /** The login is over: the slot is given back, if it is still held. */
  done(): void {
    if (!this.#held) return
    this.#held = false
    const { loggingIn, metrics } = this.relay
    loggingIn.release(this.ip)
    metrics.loggingIn.set(loggingIn.total)
  }
}

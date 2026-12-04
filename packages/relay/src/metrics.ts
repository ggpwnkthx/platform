import { Counter, Gauge, Registry } from '@prometheus-io/client'

/**
 * The relay's counters, in the Prometheus text exposition format.
 *
 * One registry belongs to one relay: two relays in the same process keep their own counts,
 * and a scrape of one says nothing of the other. Nothing is labelled with a role, a user or
 * an address: a label's value is a series, and those would be unbounded.
 */
export class RelayMetrics {
  /** The registry these metrics live in, and the only one they are exposed from. */
  readonly registry = new Registry()
  readonly upgrades = new Counter(
    this.#family('relay_upgrade_total', 'WebSocket upgrades, by result.', 'result')
  )
  readonly sessions = new Counter(
    this.#family('relay_sessions_total', 'Sessions, by how they ended.', 'outcome')
  )
  readonly auth = new Counter(
    this.#family('relay_auth_total', 'Authentications, by result.', 'result')
  )
  readonly upstreamFailures = new Counter(
    this.#family('relay_upstream_failures_total', 'Upstream failures, by reason.', 'reason')
  )
  readonly active = new Gauge(this.#family('relay_active_sessions', 'Sessions open now.'))
  readonly loggingIn = new Gauge(
    this.#family(
      'relay_logging_in_sessions',
      'Sessions logging in now: not accepted by the database yet.'
    )
  )
  readonly bytes = new Counter(
    this.#family('relay_bytes_total', 'Bytes proxied, by direction.', 'direction')
  )
  readonly pending = new Gauge(
    this.#family('relay_pending_bytes', 'Bytes queued, by direction.', 'direction')
  )

  #family<Label extends string>(name: string, help: string, ...labelNames: Label[]) {
    return { name, help, labelNames, registers: [this.registry] }
  }
}

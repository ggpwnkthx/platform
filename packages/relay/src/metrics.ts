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
  /** WebSocket upgrades, by result. */
  readonly upgrades: Counter<'result'>
  /** Sessions, by how they ended. */
  readonly sessions: Counter<'outcome'>
  /** Authentications, by result. */
  readonly auth: Counter<'result'>
  /** Upstream failures, by reason. */
  readonly upstreamFailures: Counter<'reason'>
  /** Sessions open now. */
  readonly active: Gauge
  /** Bytes proxied, by direction. */
  readonly bytes: Counter<'direction'>
  /** Bytes queued, by direction. */
  readonly pending: Gauge<'direction'>

  constructor() {
    this.upgrades = new Counter({
      name: 'relay_upgrade_total',
      help: 'WebSocket upgrades, by result.',
      labelNames: ['result'],
      registers: [this.registry],
    })
    this.sessions = new Counter({
      name: 'relay_sessions_total',
      help: 'Sessions, by how they ended.',
      labelNames: ['outcome'],
      registers: [this.registry],
    })
    this.auth = new Counter({
      name: 'relay_auth_total',
      help: 'Authentications, by result.',
      labelNames: ['result'],
      registers: [this.registry],
    })
    this.upstreamFailures = new Counter({
      name: 'relay_upstream_failures_total',
      help: 'Upstream failures, by reason.',
      labelNames: ['reason'],
      registers: [this.registry],
    })
    this.active = new Gauge({
      name: 'relay_active_sessions',
      help: 'Sessions open now.',
      registers: [this.registry],
    })
    this.bytes = new Counter({
      name: 'relay_bytes_total',
      help: 'Bytes proxied, by direction.',
      labelNames: ['direction'],
      registers: [this.registry],
    })
    this.pending = new Gauge({
      name: 'relay_pending_bytes',
      help: 'Bytes queued, by direction.',
      labelNames: ['direction'],
      registers: [this.registry],
    })
  }

  /** The exposition, as Prometheus reads it. */
  render(): Promise<string> {
    return this.registry.metrics()
  }
}

import type { Metric, Metrics } from './metrics.ts'

/**
 * The metrics the relay keeps: what it did, and what is happening now.
 *
 * They are their own thing, apart from the relay's state, because the relay's counters
 * change with every session and these do not.
 */
export class RelayMetrics {
  /** WebSocket upgrades, by result. */
  readonly upgrades: Metric
  /** Sessions, by how they ended. */
  readonly sessions: Metric
  /** Authentications, by result. */
  readonly auth: Metric
  /** Upstream failures, by reason. */
  readonly upstreamFailures: Metric
  /** Sessions open now. */
  readonly active: Metric
  /** Bytes proxied, by direction. */
  readonly bytes: Metric
  /** Bytes queued, by direction. */
  readonly pending: Metric

  constructor(metrics: Metrics) {
    this.upgrades = metrics.counter('relay_upgrade_total', 'WebSocket upgrades, by result.')
    this.sessions = metrics.counter('relay_sessions_total', 'Sessions, by how they ended.')
    this.auth = metrics.counter('relay_auth_total', 'Authentications, by result.')
    this.upstreamFailures = metrics.counter(
      'relay_upstream_failures_total',
      'Upstream failures, by reason.'
    )
    this.active = metrics.gauge('relay_active_sessions', 'Sessions open now.')
    this.bytes = metrics.counter('relay_bytes_total', 'Bytes proxied, by direction.')
    this.pending = metrics.gauge('relay_pending_bytes', 'Bytes queued, by direction.')
  }
}

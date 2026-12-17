import type { Server } from 'bun'
import { Slots } from './counters.ts'
import { gate } from './gate.ts'
import type { Held } from './held.ts'
import { MAX_MESSAGE } from './limits.ts'
import { logger } from './log.ts'
import { RelayMetrics } from './metrics.ts'
import { RelaySession, type SessionData } from './session.ts'
import { settings, type Settings } from './settings.ts'

export { settings, type Settings } from './settings.ts'

/** The relay, and the ports it answers on. */
export interface Relay {
  port: number
  /** The port the metrics are served on, when they are served at all. */
  metricsPort?: number
  stop(): void
}

/**
 * The relay: the WebSocket in front of PostgreSQL's port.
 *
 * It does what PostgreSQL's protocol needs and nothing more. It reads the startup packet, so
 * that it knows the role and the database. It answers the OAuth challenge, so that it knows
 * the token is one PostgreSQL will accept and how long it lives. Then it carries the bytes,
 * both ways, and counts what it does.
 */
export function startRelay(cfg: Settings): Relay {
  const relay: Held = {
    settings: cfg,
    metrics: new RelayMetrics(),
    log: logger(cfg.logLevel),
    addresses: new Slots(),
    loggingIn: new Slots(),
    roles: new Slots(),
    keys: new Set(),
  }
  const server = Bun.serve<SessionData>({
    hostname: cfg.listen,
    port: cfg.listenPort,
    tls: cfg.cert && cfg.key ? { cert: cfg.cert, key: cfg.key } : undefined,
    fetch: gate(relay),
    websocket: {
      maxPayloadLength: MAX_MESSAGE,
      perMessageDeflate: false,
      // The session's own lifetime ends the session, not an idle timer.
      idleTimeout: 0,
      open: (ws) => {
        ws.data.session = new RelaySession(relay, ws)
      },
      message: (ws, message) => ws.data.session?.receive(message),
      close: (ws) => ws.data.session?.close('client_closed'),
      drain: (ws) => ws.data.session?.flush(),
    },
  })
  const metricsServer = startMetrics(cfg, relay.metrics)
  relay.log('relay.started', {
    listen: `${cfg.listen}:${server.port}`,
    metrics: metricsServer ? `${cfg.metricsBind}:${metricsServer.port}` : null,
    upstream: `${cfg.host}:${cfg.port}/${cfg.database}`,
    origins: cfg.origins,
    tls: cfg.cert ? 'required' : 'off',
    peer: cfg.peer,
    allowed_roles: cfg.allowedRoles?.length ? cfg.allowedRoles : null,
    max_sessions: cfg.max,
    per_ip: cfg.perIP,
    per_role: cfg.perRole,
    max_logging_in: cfg.maxLoggingIn,
    login_seconds: cfg.loginSeconds,
    upgrades_per_ip: cfg.upgradesPerIP,
    session_seconds: cfg.ttl,
  })
  return {
    port: server.port ?? 0,
    metricsPort: metricsServer?.port,
    stop() {
      server.stop(true)
      metricsServer?.stop(true)
    },
  }
}

/** The metrics, on their own listener: they are not served where the browser connects. */
function startMetrics(cfg: Settings, metrics: RelayMetrics): Server<undefined> | undefined {
  if (!cfg.metricsBind || cfg.metricsBind === 'off') return undefined
  return Bun.serve({
    hostname: cfg.metricsBind,
    port: cfg.metricsPort ?? 9091,
    fetch: async (request) => {
      const path = new URL(request.url).pathname
      if (path === '/metrics')
        return new Response(await metrics.registry.metrics(), {
          headers: { 'content-type': 'text/plain; version=0.0.4; charset=utf-8' },
        })
      if (path === '/health') return new Response('ok')
      return new Response('not found', { status: 404 })
    },
  })
}

if (import.meta.main) {
  const relay = startRelay(settings())
  const stop = () => {
    relay.stop()
    process.exit(0)
  }
  process.on('SIGTERM', stop)
  process.on('SIGINT', stop)
}

import type { Server } from 'bun'
import { Logger } from './log.ts'
import { RelayMetrics } from './metrics.ts'
import { settings, type Settings } from './settings.ts'
import { RelayState } from './state.ts'
import { MAX_MESSAGE } from './message.ts'
import type { SessionData } from './pump.ts'

export { settings, type Settings } from './settings.ts'

/** The relay, and the ports it answers on. */
export interface Relay {
  server: Server<SessionData>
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
  const metrics = new RelayMetrics()
  const logger = new Logger(cfg.logLevel ?? 'info')
  const relay = new RelayState(cfg, metrics, logger)
  const server = Bun.serve<SessionData>({
    hostname: cfg.listen,
    port: cfg.listenPort,
    tls: { cert: cfg.cert, key: cfg.key },
    fetch: (request, bun) => relay.fetch(request, bun),
    websocket: {
      maxPayloadLength: MAX_MESSAGE,
      perMessageDeflate: false,
      // The session's own lifetime ends the session, not an idle timer.
      idleTimeout: 0,
      open: (ws) => relay.open(ws),
      message: (ws, message) => relay.message(ws, message),
      close: (ws) => relay.close(ws),
      drain: (ws) => relay.drain(ws),
    },
  })
  const metricsServer = startMetrics(cfg, metrics)
  return {
    server,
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
  const bind = cfg.metricsBind ?? 'off'
  if (!bind || bind === 'off') return undefined
  return Bun.serve({
    hostname: bind,
    port: cfg.metricsPort ?? 9091,
    fetch: async (request) => {
      const path = new URL(request.url).pathname
      if (path === '/metrics')
        return new Response(await metrics.render(), {
          headers: { 'content-type': 'text/plain; version=0.0.4; charset=utf-8' },
        })
      if (path === '/health') return new Response('ok', { status: 200 })
      return new Response('not found', { status: 404 })
    },
  })
}

if (import.meta.main) {
  const cfg = settings()
  const logger = new Logger(cfg.logLevel)
  const relay = startRelay(cfg)
  logger.info('relay.started', {
    listen: `${cfg.listen}:${relay.port}`,
    metrics: relay.metricsPort ? `${cfg.metricsBind}:${relay.metricsPort}` : null,
    upstream: `${cfg.host}:${cfg.port}/${cfg.database}`,
    origins: cfg.origins,
    allowed_roles: cfg.allowedRoles?.length ? cfg.allowedRoles : null,
    max_sessions: cfg.max,
    per_ip: cfg.perIP,
    per_role: cfg.perRole,
    session_seconds: cfg.ttl,
  })
  const stop = () => {
    relay.stop()
    process.exit(0)
  }
  process.on('SIGTERM', stop)
  process.on('SIGINT', stop)
}

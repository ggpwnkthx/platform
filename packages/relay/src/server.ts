import type { Server, ServerWebSocket } from 'bun'
import { Counters } from './counters.ts'
import { Gate } from './gate.ts'
import { MAX_MESSAGE } from './limits.ts'
import { Logger } from './log.ts'
import { RelayMetrics } from './metrics.ts'
import type { SessionData } from './pump.ts'
import { Session } from './session.ts'
import { settings, type Settings } from './settings.ts'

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
  const counters = new Counters()
  const gate = new Gate(cfg, counters, metrics, logger)
  const server = Bun.serve<SessionData>({
    hostname: cfg.listen,
    port: cfg.listenPort,
    tls: { cert: cfg.cert, key: cfg.key },
    fetch: (request, bun) => gate.fetch(request, bun),
    websocket: {
      maxPayloadLength: MAX_MESSAGE,
      perMessageDeflate: false,
      // The session's own lifetime ends the session, not an idle timer.
      idleTimeout: 0,
      open: (ws) => open(cfg, counters, metrics, logger, ws),
      message: (ws, message) => ws.data.session?.receive(message),
      close: (ws) => close(counters, metrics, ws),
      drain: (ws) => ws.data.session?.flush(),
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

/** A session begins: it is counted, and it holds a slot for its address. */
function open(
  cfg: Settings,
  counters: Counters,
  metrics: RelayMetrics,
  logger: Logger,
  ws: ServerWebSocket<SessionData>
): void {
  counters.takeSession(ws.data.ip)
  metrics.active.set(counters.open)
  ws.data.session = new Session(cfg, metrics, counters, logger, ws)
}

/** A session ends: it is counted, and its address's slot is given back. */
function close(counters: Counters, metrics: RelayMetrics, ws: ServerWebSocket<SessionData>): void {
  const session = ws.data.session
  if (!session) return
  ws.data.session = undefined
  counters.releaseSession(session.ip)
  metrics.active.set(counters.open)
  session.end('client_closed')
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

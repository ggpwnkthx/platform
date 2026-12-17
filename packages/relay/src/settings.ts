import { readFileSync } from 'node:fs'
import { AUTH_SECONDS } from './limits.ts'
import { logLevel, type LogLevel } from './log.ts'

/**
 * What the relay is told by its environment: where PostgreSQL is, who may open a session,
 * and how many sessions an address, and a role, may hold at once.
 *
 * The relay answers the network itself: it holds TLS for the browser and for PostgreSQL, and
 * it checks the origin of every session. So the origins it is given are exact and https, and
 * the certificate it serves is its own.
 */
export interface Settings {
  /** The origins that may open a session. Each is an exact https origin. */
  origins: string[]
  /** The database a session may open. */
  database: string
  /** PostgreSQL's host. */
  host: string
  /** PostgreSQL's port. */
  port: number
  /** The authority that signs PostgreSQL's certificate, when it is not one the system knows. */
  ca?: Buffer
  /**
   * The relay's own certificate, for the browser. Not held where an edge terminates TLS in
   * front of the relay and speaks to it in the clear.
   */
  cert?: Buffer
  /** The relay's own key, for the browser. Not held where an edge terminates TLS in front of it. */
  key?: Buffer
  /** The address the relay listens on. */
  listen: string
  /** The port the relay listens on. */
  listenPort: number
  /** How many sessions may be open at once. */
  max: number
  /** How many sessions one address may hold at once. */
  perIP: number
  /** How many sessions one role may hold at once. */
  perRole: number
  /**
   * How many sessions may be logging in at once: those the database has not accepted yet.
   * A session that opens and never answers the challenge holds a slot of the relay for as
   * long as it may log in, so the sessions that are not signed in have a budget of their own,
   * and the signed-in ones are not kept out by them.
   */
  maxLoggingIn: number
  /**
   * How long a session may take to log in, in seconds. A shorter window holds a login slot
   * for less time, so a client that opens sessions and never signs them in costs the others
   * less; a longer one is more patient with a slow database.
   */
  loginSeconds: number
  /** How many times one address may ask for a session in a second. */
  upgradesPerIP: number
  /** How long a session may last, in seconds. */
  ttl: number
  /** Roles the relay will ask for. Empty means any role PostgreSQL will authorize. */
  allowedRoles?: string[]
  /**
   * How the upstream asks a session to authenticate: PostgreSQL's own OAuth challenge, which
   * the relay answers with the browser's token, or a password, which a managed PostgreSQL asks
   * for and takes the same token as. With a password the relay carries the exchange and reads
   * nothing of it, so it cannot say when the token ends.
   */
  upstreamAuth: 'oauth' | 'password'
  /**
   * Whether the upstream must speak the protocol's ALPN. An endpoint that terminates TLS in a
   * gateway of its own may negotiate none; there the certificate is still checked.
   */
  upstreamAlpn: 'required' | 'off'
  /**
   * Where the address a session is counted by comes from: the peer of the connection, or the
   * rightmost X-Forwarded-For of an edge that terminates TLS in front of the relay and is the
   * only way to its listener.
   */
  peer: 'socket' | 'forwarded'
  /** Where the metrics are served: an address, or 'off' for nowhere. */
  metricsBind?: string
  /** The port the metrics are served on. */
  metricsPort?: number
  /** How much the relay says about what it is doing. */
  logLevel?: LogLevel
}

/**
 * The relay's settings, from the environment it is given.
 *
 * The names are PostgreSQL's own where the setting is about PostgreSQL, and the relay's own
 * where it is about the relay.
 */
export function settings(env: NodeJS.ProcessEnv = process.env): Settings {
  function need(key: string): string {
    if (!env[key]) throw new Error('Missing ' + key)
    return env[key] as string
  }
  function number(key: string, fallback: number, max: number): number {
    const n = Number(env[key] ?? fallback)
    if (!Number.isSafeInteger(n) || n < 1 || n > max) throw new Error('Invalid ' + key)
    return n
  }
  function choice<T extends string>(key: string, fallback: T, allowed: readonly T[]): T {
    const value = (env[key] ?? fallback) as T
    if (!allowed.includes(value)) throw new Error('Invalid ' + key)
    return value
  }
  const origins = need('RELAY_ORIGINS')
    .split(',')
    .map((s) => s.trim())
  if (origins.some((s) => new URL(s).protocol !== 'https:' || new URL(s).origin !== s))
    throw new Error('Expected exact HTTPS origins')
  const allowedRoles = (env.RELAY_ALLOWED_ROLES ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
  for (const role of allowedRoles)
    if (role.includes('\0') || Buffer.byteLength(role) > 63)
      throw new Error('Invalid RELAY_ALLOWED_ROLES')
  // Asked for before the certificates are read, so that a value the relay does not carry is
  // said as such rather than as a missing file.
  const upstreamAuth = choice('RELAY_UPSTREAM_AUTH', 'oauth', ['oauth', 'password'] as const)
  const upstreamAlpn = choice('RELAY_UPSTREAM_ALPN', 'required', ['required', 'off'] as const)
  const tls = choice('RELAY_TLS', 'required', ['required', 'off'] as const)
  const peer = choice('RELAY_PEER', 'socket', ['socket', 'forwarded'] as const)
  // A client writes that header as it likes. Only a relay that no client speaks to directly —
  // one behind an edge that terminates TLS, with nothing else able to reach its listener — may
  // count a session by it; with TLS of its own the relay cannot tell an edge from a client.
  if (peer === 'forwarded' && tls !== 'off')
    throw new Error('RELAY_PEER=forwarded needs RELAY_TLS=off')
  return {
    origins,
    database: need('PGDATABASE'),
    host: need('PGHOST'),
    port: number('PGPORT', 5432, 65535),
    ca: env.PGSSLROOTCERT ? readFileSync(env.PGSSLROOTCERT) : undefined,
    cert: tls === 'off' ? undefined : readFileSync(need('RELAY_TLS_CERT')),
    key: tls === 'off' ? undefined : readFileSync(need('RELAY_TLS_KEY')),
    listen: env.RELAY_BIND ?? '127.0.0.1',
    listenPort: number('RELAY_PORT', 8081, 65535),
    max: number('RELAY_MAX_SESSIONS', 32, 4096),
    perIP: number('RELAY_PER_IP', 8, 4096),
    perRole: number('RELAY_PER_ROLE', 4, 4096),
    maxLoggingIn: number('RELAY_MAX_LOGGING_IN', 8, 4096),
    loginSeconds: number('RELAY_LOGIN_SECONDS', AUTH_SECONDS, 60),
    upgradesPerIP: number('RELAY_UPGRADES_PER_IP', 32, 4096),
    ttl: number('RELAY_SESSION_SECONDS', 900, 86400),
    allowedRoles,
    upstreamAuth,
    upstreamAlpn,
    peer,
    metricsBind: env.RELAY_METRICS_BIND ?? '127.0.0.1',
    metricsPort: number('RELAY_METRICS_PORT', 9091, 65535),
    logLevel: logLevel(env.RELAY_LOG_LEVEL),
  }
}

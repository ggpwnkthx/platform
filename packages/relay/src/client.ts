/**
 * The relay, as a client of it: a PostgreSQL session in the browser, over the relay's
 * WebSocket.
 *
 * The driver is Neon's serverless build of node-postgres: it speaks PostgreSQL's protocol
 * over a WebSocket, and the relay carries the bytes. The relay checks the origin, reads
 * the startup packet, and passes PostgreSQL's OAuth challenge between the browser and the
 * database. The token is the login, and the database decides what the session may do.
 */
import { Client, neonConfig, types } from '@neondatabase/serverless'
import { typeParsers, withToken } from '@platform/core/token-client'

/** What a session needs: where the relay is, and who the session is. */
export interface Login {
  /** The relay's address, as the site's configuration names it: `wss://host/pg`. */
  relay: string
  /** The database the session may open. */
  database: string
  /** The role to open it as: the claim of the token that names it. */
  role: string
  /** The token that is the login. */
  token: string
  /** How long a statement may take, in milliseconds. */
  statementTimeoutMs?: number
  /** The name the session carries, which PostgreSQL shows in its logs. */
  applicationName?: string
}

/** A session: the driver's own client, which speaks PostgreSQL's protocol. */
export type Session = Client

/** The driver's Client, answering PostgreSQL's OAuth challenge with the token it is given. */
export const TokenClient = withToken(Client)

/**
 * The driver's own settings, with the token beside them. The driver's types do not know
 * `token`, so the login is not written inside the call. They are the driver's, and not the
 * relay's own `settings`: a site that uses both halves is not left with two of the name.
 *
 * It points the driver at the relay as well: the WebSocket is the driver's own setting,
 * and it is global, so every session of the page speaks over the same one.
 */
export function driverSettings(login: Login) {
  const relay = new URL(login.relay)
  // The driver speaks PostgreSQL's protocol over a WebSocket, and adds the scheme itself.
  neonConfig.wsProxy = () => `${relay.host}${relay.pathname}${relay.search}`
  neonConfig.useSecureWebSocket = relay.protocol === 'wss:'
  // TLS is the WebSocket's, so the driver asks PostgreSQL for none.
  neonConfig.forceDisablePgSSL = true
  // Nothing is sent ahead of PostgreSQL's own question: there is no password to pipeline.
  neonConfig.pipelineConnect = false
  return {
    host: relay.hostname,
    user: login.role,
    database: login.database,
    token: login.token,
    ssl: false,
    application_name: login.applicationName ?? 'platform',
    connectionTimeoutMillis: 10000,
    types: typeParsers(types),
  }
}

/**
 * The timeouts of a session, said once the session is open.
 *
 * They cannot be asked for in the startup packet: the relay reads that packet, and admits
 * the few fields PostgreSQL's own protocol names. So they are said afterwards, as what they
 * are: statements of the session's own.
 */
export const timeouts = async (client: { query(text: string): Promise<unknown> }, ms: number) => {
  await client.query(`SET statement_timeout = '${ms}ms'`)
  await client.query(`SET idle_in_transaction_session_timeout = '${ms}ms'`)
}

/** One PostgreSQL session through the relay, as the role the token names. */
export async function open(login: Login): Promise<Session> {
  const client = new TokenClient(driverSettings(login))
  // A login the server closes later must not be an unhandled error: the next query says so.
  client.on('error', () => undefined)
  await client.connect()
  await timeouts(client, login.statementTimeoutMs ?? 15000)
  return client
}

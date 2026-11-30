import { startRelay, type Settings } from '@platform/relay'
import { certificate, origin } from '@platform/relay/testkit'
import { Upstream } from '@platform/relay/upstream'

/**
 * The stands the relay's tests need: a PostgreSQL 18 with the token validator, and a relay
 * in front of it.
 *
 * The relay answers the network itself now: it holds TLS for the browser, and it speaks
 * PostgreSQL's protocol to PostgreSQL. So a stand-in for the database has to answer the way
 * PostgreSQL does, and the relay has to be given a certificate of its own.
 */

/** The certificate the relay and the database share, made for this test. */
export const { cert, key } = certificate()

/**
 * A PostgreSQL 18 with the token validator: it asks for a bearer, and it opens the session
 * for the one it accepts.
 *
 * With an engine behind it, the stand-in is the validator in front of that engine: the
 * session it opens is the engine's.
 */
export async function tokenServer(
  accept: string,
  engine?: { host: string; port: number }
): Promise<Upstream> {
  const upstream = new Upstream(cert, key, accept, engine)
  await upstream.listen()
  return upstream
}

/** The settings a relay runs under in these tests. */
export const settings = (upstream: Upstream, database = 'platform'): Settings => ({
  origins: [origin],
  database,
  host: 'localhost',
  port: upstream.port,
  ca: cert,
  cert,
  key,
  listen: 'localhost',
  listenPort: 0,
  max: 10,
  perRole: 4,
  perIP: 4,
  ttl: 60,
})

/** The relays these tests opened, and the addresses they answer on. */
export const relays: { stop(): void }[] = []

/** A relay in front of a database, and the address the browser opens a session on. */
export function relayTo(upstream: Upstream, database = 'platform'): string {
  const relay = startRelay(settings(upstream, database))
  relays.push(relay)
  return `wss://localhost:${relay.port}/pg`
}

/** Close every relay these tests opened. */
export const stopRelays = () => {
  for (const relay of relays) relay.stop()
  relays.length = 0
}

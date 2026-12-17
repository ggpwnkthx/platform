/**
 * The relay behind an edge that terminates TLS: it answers the edge in the clear, and it counts
 * a session by the address the edge says the session came from.
 */
import { expect, test as declared } from 'bun:test'
import { test } from './testkit.ts'
import * as kit from './testkit.ts'

/** The address an edge writes: what it saw, after whatever a client wrote before it. */
const seen = '203.0.113.7'

declared('the relay answers its edge in the clear', async () => {
  using relay = kit.edgeRelayFor()
  expect((await kit.get(relay, '/health')).status).toBe(200)
  // Nothing of the gate is left out: an origin it does not know is still refused.
  expect((await kit.get(relay, '/pg', 'https://elsewhere.example')).status).toBe(403)
})

declared('a session is counted by the address the edge forwards', async () => {
  using relay = kit.edgeRelayFor({ perIP: 1 })
  await kit.connect(relay, kit.origin, seen)
  // One edge, two addresses: the limit of the first is not spent by the second.
  await kit.connect(relay, kit.origin, '203.0.113.8')
  await expect(kit.connect(relay, kit.origin, seen)).rejects.toThrow(/503/)
})

declared('the rate is the forwarded address’s own', async () => {
  using relay = kit.edgeRelayFor({ upgradesPerIP: 1 })
  await kit.connect(relay, kit.origin, seen)
  await expect(kit.connect(relay, kit.origin, seen)).rejects.toThrow(/429/)
  await kit.connect(relay, kit.origin, '203.0.113.8')
})

declared('what a client wrote is not what the edge saw', async () => {
  using relay = kit.edgeRelayFor({ perIP: 1 })
  await kit.connect(relay, kit.origin, seen)
  // The client wrote the address whose session is open. The edge appended the one it saw, and
  // that is the one the relay counts: the second session is another address's, and is admitted.
  await kit.connect(relay, kit.origin, `${seen}, 198.51.100.1`)
  expect((await kit.get(relay, '/pg', kit.origin, '198.51.100.1')).status).toBe(503)
})

declared('a request that names no address is counted as the edge', async () => {
  using relay = kit.edgeRelayFor({ perIP: 1 })
  await kit.connect(relay)
  // Nothing forwarded, or something that is not an address: the limits of the edge hold for
  // everyone together, which is what they do when the relay cannot tell them apart.
  for (const forwarded of [undefined, '', 'not an address'])
    await expect(kit.connect(relay, kit.origin, forwarded)).rejects.toThrow(/503/)
})

test('a session is carried behind the edge as it is', { timeout: 10000 }, async () => {
  using pg = await kit.postgres()
  using relay = kit.edgeRelayFor({ port: pg.port, ca: kit.certificate() })
  const ws = await kit.login(relay, 't', seen)
  await kit.ready(ws)
  // The upstream is still verified TLS with the protocol's ALPN; only the browser's end is plain.
  const query = kit.message('Q', Buffer.from('SELECT 1\0'))
  ws.send(query)
  expect((await kit.said(ws)).equals(query)).toBe(true)
  ws.close()
})

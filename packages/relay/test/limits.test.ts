import { test, expect } from 'bun:test'
import { rmSync } from 'node:fs'
import { startRelay } from '../src/server.ts'
import { answer, certificate, closed, open, origin, said, start } from './testkit.ts'
import { Upstream } from './upstream.ts'

/** The limits the relay keeps: how many sessions one role, and one address, may hold. */
test('the relay holds a role to the sessions it may hold', { timeout: 10000 }, async () => {
  const { dir, cert, key } = certificate()
  const upstream = new Upstream(cert, key, 'the.right.token')
  await upstream.listen()
  const relay = startRelay({
    cert,
    key,
    ca: cert,
    host: 'localhost',
    port: upstream.port,
    database: 'app',
    origins: [origin],
    listen: 'localhost',
    listenPort: 0,
    max: 10,
    perRole: 1,
    perIP: 4,
    ttl: 15,
    logLevel: 'off',
  })
  try {
    const url = 'wss://localhost:' + relay.port + '/pg'
    const session = async () => {
      const ws = await open(url, { tls: { ca: cert }, headers: { Origin: origin } })
      ws.send(start)
      await said(ws)
      ws.send(answer())
      return closed(ws)
    }
    const first = session()
    await Bun.sleep(100)
    // The second session of the same role is refused: the first holds the only slot.
    expect(await session()).toMatchObject({ code: 1008 })
    first.catch(() => undefined)
  } finally {
    relay.stop()
    upstream.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the relay holds an address to the sessions it may hold', { timeout: 10000 }, async () => {
  const { dir, cert, key } = certificate()
  const upstream = new Upstream(cert, key, 'the.right.token')
  await upstream.listen()
  const relay = startRelay({
    cert,
    key,
    ca: cert,
    host: 'localhost',
    port: upstream.port,
    database: 'app',
    origins: [origin],
    listen: 'localhost',
    listenPort: 0,
    max: 10,
    perRole: 4,
    perIP: 1,
    ttl: 15,
    logLevel: 'off',
  })
  try {
    const url = 'wss://localhost:' + relay.port + '/pg'
    const first = await open(url, { tls: { ca: cert }, headers: { Origin: origin } })
    // The second session from the same address is refused before it is opened.
    const refused = await fetch('https://localhost:' + relay.port + '/pg', {
      headers: { Origin: origin },
      tls: { ca: cert },
    })
    expect(refused.status).toBe(503)
    first.close()
  } finally {
    relay.stop()
    upstream.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

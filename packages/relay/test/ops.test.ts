import { test, expect } from 'bun:test'
import { rmSync } from 'node:fs'
import tls from 'node:tls'
import { startRelay } from '../src/server.ts'
import { auth, certificate, closed, open, origin, packet, start, word } from './testkit.ts'

/** The relay as the tests use it: its own listener, and no metrics listener at all. */
function relayFor(overrides: Partial<Parameters<typeof startRelay>[0]> = {}) {
  const { dir, cert, key } = certificate()
  const relay = startRelay({
    cert,
    key,
    ca: cert,
    host: 'localhost',
    port: 5432,
    database: 'app',
    origins: [origin],
    listen: 'localhost',
    listenPort: 0,
    max: 10,
    perRole: 4,
    perIP: 4,
    ttl: 15,
    logLevel: 'off',
    ...overrides,
  })
  return {
    relay,
    cert,
    cleanup() {
      relay.stop()
      rmSync(dir, { recursive: true, force: true })
    },
  }
}

test('a text frame is a protocol fault, and the browser is told so', {
  timeout: 10000,
}, async () => {
  const { relay, cert, cleanup } = relayFor()
  try {
    const ws = await open('wss://localhost:' + relay.port + '/pg', {
      tls: { ca: cert },
      headers: { Origin: origin },
    })
    ws.send('not a message')
    expect(await closed(ws)).toEqual({ code: 1008, reason: 'protocol error' })
  } finally {
    cleanup()
  }
})

test('a database that will not offer OAUTHBEARER is an upstream failure', {
  timeout: 10000,
}, async () => {
  const { dir, cert, key } = certificate()
  const upstream = tls.createServer({ cert, key, ALPNProtocols: ['postgresql'] }, (s) => {
    s.on('error', () => {})
    // AuthenticationOk where the challenge belongs.
    s.once('data', () => s.write(auth(0)))
  })
  upstream.listen(0, 'localhost')
  await new Promise((resolve) => upstream.once('listening', resolve))
  const address = upstream.address()
  const port = address && typeof address === 'object' ? address.port : 0
  const relay = startRelay({
    cert,
    key,
    ca: cert,
    host: 'localhost',
    port,
    database: 'app',
    origins: [origin],
    listen: 'localhost',
    listenPort: 0,
    max: 10,
    perRole: 4,
    perIP: 4,
    ttl: 15,
    logLevel: 'off',
  })
  try {
    const ws = await open('wss://localhost:' + relay.port + '/pg', {
      tls: { ca: cert },
      headers: { Origin: origin },
    })
    ws.send(start)
    expect(await closed(ws)).toEqual({ code: 1011, reason: 'upstream failure' })
  } finally {
    relay.stop()
    upstream.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the relay says when it is ready, and when it is busy', { timeout: 10000 }, async () => {
  const { relay, cert, cleanup } = relayFor({ max: 1 })
  try {
    const ready = await fetch('https://localhost:' + relay.port + '/ready', { tls: { ca: cert } })
    expect(ready.status).toBe(200)
    expect(await ready.text()).toBe('ready')
    const ws = await open('wss://localhost:' + relay.port + '/pg', {
      tls: { ca: cert },
      headers: { Origin: origin },
    })
    const busy = await fetch('https://localhost:' + relay.port + '/ready', { tls: { ca: cert } })
    expect(busy.status).toBe(503)
    ws.close()
  } finally {
    cleanup()
  }
})

test('the metrics are served on their own listener', { timeout: 10000 }, async () => {
  const { relay, cert, cleanup } = relayFor({
    metricsBind: '127.0.0.1',
    metricsPort: 0,
  })
  try {
    expect(relay.metricsPort).toBeGreaterThan(0)
    const refused = await fetch('https://localhost:' + relay.port + '/pg', {
      headers: { origin: 'https://elsewhere.example' },
      tls: { ca: cert },
    })
    expect(refused.status).toBe(403)
    const scrape = await fetch('http://127.0.0.1:' + relay.metricsPort + '/metrics')
    expect(scrape.status).toBe(200)
    const text = await scrape.text()
    expect(text).toContain('# TYPE relay_upgrade_total counter')
    expect(text).toContain('relay_upgrade_total{result="denied_origin"} 1')
    expect(text).toContain('# TYPE relay_active_sessions gauge')
  } finally {
    cleanup()
  }
})

test('a role that is not allowed is refused before a backend is used', {
  timeout: 10000,
}, async () => {
  const { relay, cert, cleanup } = relayFor({
    allowedRoles: ['reader'],
    metricsBind: '127.0.0.1',
    metricsPort: 0,
  })
  try {
    const ws = await open('wss://localhost:' + relay.port + '/pg', {
      tls: { ca: cert },
      headers: { Origin: origin },
    })
    // A role the relay does not offer: the database is never asked for it.
    ws.send(packet(Buffer.concat([word(196608), Buffer.from('user\0other\0database\0app\0\0')])))
    expect(await closed(ws)).toEqual({ code: 1008, reason: 'not permitted' })
    const scrape = await fetch('http://127.0.0.1:' + relay.metricsPort + '/metrics')
    const text = await scrape.text()
    expect(text).toContain('relay_auth_total{result="role_not_allowed"} 1')
  } finally {
    cleanup()
  }
})

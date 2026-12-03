import { test, expect } from 'bun:test'
import { rmSync } from 'node:fs'
import tls from 'node:tls'
import { Client, neonConfig, type ClientConfig } from '@neondatabase/serverless'
import { withToken } from '@platform/core/token-client'
import { startRelay } from '../src/server.ts'
import {
  answer,
  auth,
  certificate,
  closed,
  DriverSocket,
  message,
  open,
  origin,
  packet,
  said,
  start,
  word,
} from './testkit.ts'

test('WSS to verified direct TLS: OAuth, query, cancellation and fail-closed login', {
  timeout: 10000,
}, async () => {
  const { dir, cert, key } = certificate()
  let challenge = auth(10, 'OAUTHBEARER\0\0')
  const backendKey = Buffer.from('12345678')
  const cancel = packet(Buffer.concat([word(80877102), backendKey]))
  let sawCancel = false
  const upstream = tls.createServer({ cert, key, ALPNProtocols: ['postgresql'] }, (s) => {
    s.on('error', () => {})
    s.once('data', (bytes: Buffer) => {
      if (bytes.equals(cancel)) {
        sawCancel = true
        return s.end()
      }
      expect(bytes.includes(Buffer.from('user\0reader\0'))).toBe(true)
      s.write(challenge)
      s.once('data', (response: Buffer) => {
        expect(response.equals(answer())).toBe(true)
        s.write(Buffer.concat([auth(0), message('K', backendKey), message('Z', Buffer.from('I'))]))
        s.pipe(s)
      })
    })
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
  })
  try {
    const url = 'wss://localhost:' + relay.port + '/pg'
    // An origin the relay does not know is refused, with the status it says.
    const refused = await fetch('https://localhost:' + relay.port + '/pg', {
      headers: { origin: 'https://elsewhere.example' },
      tls: { ca: cert },
    })
    expect(refused.status).toBe(403)
    await expect(
      open(url, {
        tls: { ca: cert },
        headers: { Origin: 'https://elsewhere.example' },
      })
    ).rejects.toThrow(/403/)

    const ws = await open(url, { tls: { ca: cert }, headers: { Origin: origin } })
    ws.send(start.subarray(0, 6))
    ws.send(start.subarray(6))
    expect((await said(ws)).equals(challenge)).toBe(true)
    const ready = new Promise((resolve) => {
      ws.addEventListener('message', (event) => {
        if ((event as MessageEvent).data[0] === 90) resolve(undefined)
      })
    })
    ws.send(answer())
    await ready
    const query = message('Q', Buffer.from('SELECT 1\0'))
    ws.send(query)
    expect((await said(ws)).equals(query)).toBe(true)

    const c = await open(url, { tls: { ca: cert }, headers: { Origin: origin } })
    c.send(cancel)
    await closed(c)
    expect(sawCancel).toBe(true)
    ws.close()

    neonConfig.wsProxy = () => 'localhost:' + relay.port + '/pg'
    neonConfig.pipelineConnect = false
    neonConfig.webSocketConstructor = class extends DriverSocket {
      constructor(url: string) {
        super(url, cert)
      }
    }
    const TokenClient = withToken(Client)
    const config: ClientConfig & { token: string } = {
      host: 'relay.invalid',
      database: 'app',
      user: 'reader',
      token: 't',
      ssl: false,
      connectionTimeoutMillis: 2000,
    }
    const driver = new TokenClient(config)
    await driver.connect()
    // End this synthetic session without emulating PostgreSQL's Terminate handling.
    const stream = driver.connection.stream as unknown as { destroy(): void }
    stream.destroy()
    await driver.end()

    challenge = auth(0)
    const upstream2 = await open(url, { tls: { ca: cert }, headers: { Origin: origin } })
    upstream2.addEventListener('message', () => {
      throw new Error('Unexpected login acceptance')
    })
    upstream2.send(start)
    await closed(upstream2)
  } finally {
    relay.stop()
    upstream.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the relay keeps the protocol binary and within 64 KiB', { timeout: 10000 }, async () => {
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
  })
  try {
    const url = 'wss://localhost:' + relay.port + '/pg'
    // A message over the limit is refused by the server that reads it.
    const big = await open(url, { tls: { ca: cert }, headers: { Origin: origin } })
    big.send(new Uint8Array(65537))
    await closed(big)
    // The protocol is binary: a text frame is not a PostgreSQL message.
    const text = await open(url, { tls: { ca: cert }, headers: { Origin: origin } })
    text.send('not a message')
    await closed(text)
  } finally {
    relay.stop()
    rmSync(dir, { recursive: true, force: true })
  }
})

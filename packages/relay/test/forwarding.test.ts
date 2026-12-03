import { test, expect } from 'bun:test'
import { rmSync } from 'node:fs'
import tls from 'node:tls'
import { startRelay } from '../src/server.ts'
import { answer, auth, certificate, message, open, origin, said, start } from './testkit.ts'

/**
 * The handoff from authentication to byte forwarding: once PostgreSQL has accepted the token,
 * what the browser sends is carried, byte for byte, and is not read at all.
 */
test('the session carries the bytes as they are once the token is accepted', {
  timeout: 10000,
}, async () => {
  const { dir, cert, key } = certificate()
  const challenge = auth(10, 'OAUTHBEARER\0\0')
  const upstream = tls.createServer({ cert, key, ALPNProtocols: ['postgresql'] }, (socket) => {
    socket.on('error', () => {})
    socket.once('data', () => {
      socket.write(challenge)
      socket.once('data', (response: Buffer) => {
        expect(response.equals(answer())).toBe(true)
        socket.write(
          Buffer.concat([
            auth(0),
            message('K', Buffer.from('12345678')),
            message('Z', Buffer.from('I')),
          ])
        )
        // Everything after the login is carried, not read: the stand-in echoes it.
        socket.pipe(socket)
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
    logLevel: 'off',
    metricsBind: '127.0.0.1',
    metricsPort: 0,
  })
  try {
    const ws = await open('wss://localhost:' + relay.port + '/pg', {
      tls: { ca: cert },
      headers: { Origin: origin },
    })
    ws.send(start)
    expect((await said(ws)).equals(challenge)).toBe(true)
    ws.send(answer())
    // The session is open when PostgreSQL says it is ready.
    const ready = new Promise((resolve) => {
      ws.addEventListener('message', (event) => {
        if ((event as MessageEvent).data[0] === 90) resolve(undefined)
      })
    })
    await ready
    const query = message('Q', Buffer.from('SELECT 1\0'))
    ws.send(query)
    expect((await said(ws)).equals(query)).toBe(true)
    const scrape = await fetch('http://127.0.0.1:' + relay.metricsPort + '/metrics')
    const text = await scrape.text()
    expect(text).toMatch(/relay_bytes_total\{direction="to_database"\} [1-9]/)
    expect(text).toMatch(/relay_bytes_total\{direction="to_client"\} [1-9]/)
    ws.close()
  } finally {
    relay.stop()
    upstream.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

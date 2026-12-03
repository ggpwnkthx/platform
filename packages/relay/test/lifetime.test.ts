import { test, expect } from 'bun:test'
import { rmSync } from 'node:fs'
import { startRelay } from '../src/server.ts'
import { answer, certificate, closed, open, origin, said, start } from './testkit.ts'
import { Upstream } from './upstream.ts'

/** A token that says, in its own claims, when it expires. */
function token(seconds: number): string {
  const claims = btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + seconds }))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
  return `x.${claims}.y`
}

/**
 * The lifetime the token allows: a token that expires sooner than the session would ends the
 * session when it does, and not a moment later.
 */
test('a token that expires sooner ends the session sooner', { timeout: 10000 }, async () => {
  const { dir, cert, key } = certificate()
  const bearer = token(2)
  const upstream = new Upstream(cert, key, bearer)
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
    await said(ws)
    ws.send(answer(bearer))
    // The session ends when the token does, and the browser is told it expired.
    expect(await closed(ws)).toEqual({ code: 1000, reason: 'expired' })
  } finally {
    relay.stop()
    upstream.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

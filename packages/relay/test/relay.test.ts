import { expect } from 'bun:test'
import { test } from './testkit.ts'
import { Client, neonConfig, type ClientConfig } from '@neondatabase/serverless'
import { withToken } from '@platform/core/token-client'
import * as kit from './testkit.ts'

test('WSS to verified direct TLS: OAuth, query, cancellation and the driver', {
  timeout: 10000,
}, async () => {
  using pg = await kit.postgres()
  using relay = kit.relayFor({ port: pg.port })
  // An origin the relay does not know is refused, with the status it says.
  expect((await kit.get(relay, '/pg', 'https://elsewhere.example')).status).toBe(403)
  await expect(kit.connect(relay, 'https://elsewhere.example')).rejects.toThrow(/403/)

  // A startup packet that arrives in pieces is still read whole.
  const ws = await kit.connect(relay)
  ws.send(kit.start.subarray(0, 6))
  ws.send(kit.start.subarray(6))
  expect((await kit.said(ws)).equals(kit.challenge)).toBe(true)
  ws.send(kit.answer())
  await kit.ready(ws)
  // Everything after the login is carried, not read: the stand-in echoes it, and the bytes
  // are counted each way.
  const query = kit.message('Q', Buffer.from('SELECT 1\0'))
  ws.send(query)
  expect((await kit.said(ws)).equals(query)).toBe(true)
  const carried = await kit.scrape(relay)
  expect(carried).toMatch(/relay_bytes_total\{direction="to_database"\} [1-9]/)
  expect(carried).toMatch(/relay_bytes_total\{direction="to_client"\} [1-9]/)

  // A cancellation that carries the live session's key is carried to PostgreSQL.
  const cancel = kit.packet(Buffer.concat([kit.word(80877102), kit.backendKey]))
  const second = await kit.connect(relay)
  second.send(cancel)
  await kit.closed(second)
  expect(pg.cancelled).toEqual([cancel])
  ws.close()

  neonConfig.wsProxy = () => 'localhost:' + relay.port + '/pg'
  neonConfig.pipelineConnect = false
  neonConfig.webSocketConstructor = class extends kit.DriverSocket {
    constructor(url: string) {
      super(url, kit.certificate(), kit.origin)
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
})

test('the relay keeps a message within 64 KiB', { timeout: 10000 }, async () => {
  using relay = kit.relayFor()
  // A message over the limit is refused by the server that reads it.
  const big = await kit.connect(relay)
  big.send(new Uint8Array(65537))
  expect((await kit.closed(big)).code).toBeGreaterThan(1000)
})

test('WSS to a managed PostgreSQL: the token as the password, behind a gateway', {
  timeout: 10000,
}, async () => {
  using pg = await kit.passwordPostgres()
  using relay = kit.relayFor({ port: pg.port, upstreamAuth: 'password', upstreamAlpn: 'off' })
  const ws = await kit.connect(relay)
  ws.send(kit.start)
  expect((await kit.said(ws)).equals(kit.cleartext)).toBe(true)
  ws.send(kit.password())
  await kit.ready(ws)
  const query = kit.message('Q', Buffer.from('SELECT 1\0'))
  ws.send(query)
  expect((await kit.said(ws)).equals(query)).toBe(true)
  ws.close()
})

test('a password is not carried where the OAuth challenge is required', {
  timeout: 10000,
}, async () => {
  using pg = await kit.passwordPostgres()
  // The deployment says the upstream speaks the protocol's ALPN, and it does not.
  using relay = kit.relayFor({ port: pg.port, upstreamAuth: 'password' })
  const ws = await kit.connect(relay)
  ws.send(kit.start)
  expect((await kit.closed(ws)).code).toBeGreaterThan(1000)
})

import { expect } from 'bun:test'
import { test } from './testkit.ts'
import * as kit from './testkit.ts'

test('a text frame is a protocol fault, and the browser is told so', {
  timeout: 10000,
}, async () => {
  using relay = kit.relayFor()
  const ws = await kit.connect(relay)
  // The protocol is binary: a text frame is not a PostgreSQL message.
  ws.send('not a message')
  expect(await kit.closed(ws)).toEqual({ code: 1008, reason: 'protocol error' })
})

test('a database that will not offer OAUTHBEARER is an upstream failure', {
  timeout: 10000,
}, async () => {
  // AuthenticationOk where the challenge belongs.
  using pg = await kit.listen((socket) => socket.once('data', () => socket.write(kit.auth(0))))
  using relay = kit.relayFor({ port: pg.port })
  const ws = await kit.connect(relay)
  // The login fails closed: nothing the database said is carried to the browser.
  let heard = false
  ws.addEventListener('message', () => {
    heard = true
  })
  ws.send(kit.start)
  expect(await kit.closed(ws)).toEqual({ code: 1011, reason: 'upstream failure' })
  expect(heard).toBe(false)
})

test('the relay says when it is ready, and when it is busy', { timeout: 10000 }, async () => {
  using relay = kit.relayFor({ max: 1 })
  const ready = await kit.get(relay, '/ready')
  expect(ready.status).toBe(200)
  expect(await ready.text()).toBe('ready')
  await kit.connect(relay)
  expect((await kit.get(relay, '/ready')).status).toBe(503)
})

test('the metrics are served on their own listener', { timeout: 10000 }, async () => {
  using relay = kit.relayFor()
  expect(relay.metricsPort).toBeGreaterThan(0)
  expect((await kit.get(relay, '/pg', 'https://elsewhere.example')).status).toBe(403)
  const text = await kit.scrape(relay)
  expect(text).toContain('# TYPE relay_upgrade_total counter')
  expect(text).toContain('relay_upgrade_total{result="denied_origin"} 1')
  expect(text).toContain('# TYPE relay_active_sessions gauge')
})

test('a role that is not allowed is refused before a backend is used', {
  timeout: 10000,
}, async () => {
  using relay = kit.relayFor({ allowedRoles: ['reader'] })
  const ws = await kit.connect(relay)
  // A role the relay does not offer: the database is never asked for it.
  ws.send(
    kit.packet(Buffer.concat([kit.word(196608), Buffer.from('user\0other\0database\0app\0\0')]))
  )
  expect(await kit.closed(ws)).toEqual({ code: 1008, reason: 'not permitted' })
  expect(await kit.scrape(relay)).toContain('relay_auth_total{result="role_not_allowed"} 1')
})

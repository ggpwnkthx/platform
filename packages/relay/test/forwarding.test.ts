import { expect } from 'bun:test'
import { test } from './testkit.ts'
import * as kit from './testkit.ts'

/**
 * The handoff from authentication to byte forwarding: once PostgreSQL has accepted the token,
 * what the browser sends is carried, byte for byte, and is not read at all.
 */
test('the session carries the bytes as they are once the token is accepted', {
  timeout: 10000,
}, async () => {
  using pg = await kit.postgres()
  using relay = kit.relayFor({ port: pg.port })
  const ws = await kit.login(relay)
  await kit.ready(ws)
  // Everything after the login is carried, not read: the stand-in echoes it.
  const query = kit.message('Q', Buffer.from('SELECT 1\0'))
  ws.send(query)
  expect((await kit.said(ws)).equals(query)).toBe(true)
  const text = await kit.scrape(relay)
  expect(text).toMatch(/relay_bytes_total\{direction="to_database"\} [1-9]/)
  expect(text).toMatch(/relay_bytes_total\{direction="to_client"\} [1-9]/)
})

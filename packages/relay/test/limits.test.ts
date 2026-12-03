import { test, expect } from 'bun:test'
import * as kit from './testkit.ts'

/** The limits the relay keeps: how many sessions one role, and one address, may hold. */
test('the relay holds a role to the sessions it may hold', { timeout: 10000 }, async () => {
  using pg = await kit.postgres()
  using relay = kit.relayFor({ port: pg.port, perRole: 1 })
  await kit.ready(await kit.login(relay))
  // The second session of the same role is refused: the first holds the only slot.
  const second = await kit.login(relay)
  expect(await kit.closed(second)).toEqual({ code: 1008, reason: 'not permitted' })
  expect(await kit.scrape(relay)).toContain('relay_auth_total{result="role_refused"} 1')
})

test('the relay holds an address to the sessions it may hold', { timeout: 10000 }, async () => {
  using relay = kit.relayFor({ perIP: 1 })
  await kit.connect(relay)
  // The second session from the same address is refused before it is opened.
  expect((await kit.get(relay, '/pg')).status).toBe(503)
})

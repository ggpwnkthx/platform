import { expect } from 'bun:test'
import { test } from './testkit.ts'
import type { Relay } from '../src/server.ts'
import * as kit from './testkit.ts'

/** What the relay says, once it says it: a scrape is read again until it holds. */
async function scraped(relay: Relay, held: string): Promise<string> {
  for (let at = 0; at < 50; at++) {
    const text = await kit.scrape(relay)
    if (text.includes(held)) return text
    await Bun.sleep(20)
  }
  throw new Error(`The relay never said ${held}`)
}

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

/**
 * A session that opens and never signs in holds a slot for as long as it may log in, and
 * anyone may open one: the sessions that have not signed in have a budget of their own, and
 * it is given back when the database accepts a token or the session ends.
 */
test('the sessions that have not signed in have a budget of their own', {
  timeout: 10000,
}, async () => {
  using pg = await kit.postgres()
  using relay = kit.relayFor({ port: pg.port, maxLoggingIn: 1 })
  // A session that says nothing is one that is logging in, and it spends the budget.
  const silent = await kit.connect(relay)
  await scraped(relay, 'relay_logging_in_sessions 1')
  expect((await kit.get(relay, '/pg')).status).toBe(503)
  expect(await kit.scrape(relay)).toContain('relay_upgrade_total{result="denied_logging_in"} 1')
  // It ends, and the budget is free again.
  silent.close()
  await kit.closed(silent)
  await scraped(relay, 'relay_logging_in_sessions 0')
  // A session that signs in gives its place back once the database has accepted its token.
  const signed = await kit.login(relay)
  await kit.ready(signed)
  await scraped(relay, 'relay_logging_in_sessions 0')
  signed.close()
})

/** The rate is one address's own: an address cannot spend the attempts of the others. */
test('the rate is an address’s own', { timeout: 10000 }, async () => {
  using relay = kit.relayFor({ upgradesPerIP: 1, perIP: 8 })
  await kit.connect(relay)
  // The second ask in the same second is refused, though the relay has sessions to spare.
  expect((await kit.get(relay, '/pg')).status).toBe(429)
  expect(await kit.scrape(relay)).toContain('relay_upgrade_total{result="denied_rate"} 1')
})

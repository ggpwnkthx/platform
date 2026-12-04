import { expect } from 'bun:test'
import { test } from './testkit.ts'
import * as kit from './testkit.ts'

/**
 * Two relays in one process: each keeps its own counts, and each is exposed on its own port.
 * The registry is per relay, so a scrape of one says nothing of the other.
 */
test('two relays in one process keep their own metrics', { timeout: 10000 }, async () => {
  using one = kit.relayFor()
  using other = kit.relayFor()
  // An origin the relay does not know is refused, and the refusal is counted.
  expect((await kit.get(one, '/pg', 'https://elsewhere.example')).status).toBe(403)
  expect(await kit.scrape(one)).toContain('relay_upgrade_total{result="denied_origin"} 1')
  const second = await kit.scrape(other)
  expect(second).not.toContain('relay_upgrade_total{result="denied_origin"}')
  expect(second).toContain('# TYPE relay_upgrade_total counter')
})

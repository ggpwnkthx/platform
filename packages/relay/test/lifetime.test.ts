import { expect } from 'bun:test'
import { test } from './testkit.ts'
import * as kit from './testkit.ts'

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
  const bearer = token(2)
  using pg = await kit.postgres(bearer)
  using relay = kit.relayFor({ port: pg.port })
  const ws = await kit.login(relay, bearer)
  // The session ends when the token does, and the browser is told it expired.
  expect(await kit.closed(ws)).toEqual({ code: 1000, reason: 'expired' })
})

/**
 * The front door: failed sign-ins are counted by address and by account, past a limit they
 * are refused before the password is checked, and every one is logged.
 */
import { afterAll, afterEach, describe, expect, spyOn, test } from 'bun:test'
import { ACCOUNT_LIMIT, ADDRESS_LIMIT } from '../src/server/index.ts'
import { HASH, PASSWORD, post, start, visit } from './helpers.ts'

const accounts = [
  { email: 'admin@example.test', hash: HASH, username: 'admin', userID: 'u-admin' },
  { email: 'bob@example.test', hash: HASH, username: 'bob', userID: 'u-bob' },
]
// The test's own requests come from 127.0.0.1, which plays the edge: X-Forwarded-For names the
// address each attempt comes from.
const idp = await start({
  web: { trustedProxies: ['127.0.0.1', '::1'] },
  staticPasswords: accounts,
})
afterAll(() => idp.stop())

/** The password form's address, for a fresh sign-in. */
async function form(issuer = idp.issuer) {
  const first = await visit(
    `${issuer}/auth?client_id=platform-console&redirect_uri=https%3A%2F%2Fapp.example.test%2F&response_type=code&scope=openid&code_challenge=x&code_challenge_method=S256`
  )
  return new URL(first.location, issuer).href
}
const attempt = (to: string, from: string, login: string, password: string) =>
  post(to, { login, password }, { 'X-Forwarded-For': from })

describe('failed password sign-ins', () => {
  test('one address is stopped past its limit, even with the right password', async () => {
    const to = await form()
    for (let i = 0; i < ADDRESS_LIMIT; i++) {
      const { response } = await attempt(to, '198.51.100.1', `guess${i}@example.test`, 'nope')
      expect(response.status).toBe(200)
    }
    const stopped = await attempt(to, '198.51.100.1', 'admin@example.test', PASSWORD)
    expect(stopped.response.status).toBe(429)
    expect(Number(stopped.response.headers.get('retry-after'))).toBeGreaterThan(800)
    expect(stopped.html).toContain('Too many failed attempts')
    // Another address is not.
    const other = await attempt(to, '198.51.100.2', 'admin@example.test', PASSWORD)
    expect(other.response.status).toBe(303)
  })

  test('one account is stopped past its limit, from any address', async () => {
    const to = await form()
    // Spread so that no address reaches its own limit.
    for (let i = 0; i < ACCOUNT_LIMIT; i++) {
      const from = `203.0.113.${Math.floor(i / (ADDRESS_LIMIT - 1)) + 1}`
      expect((await attempt(to, from, 'Bob@Example.test', 'nope')).response.status).toBe(200)
    }
    const stopped = await attempt(to, '203.0.113.200', 'bob@example.test', PASSWORD)
    expect(stopped.response.status).toBe(429)
    // The account next to it is not.
    expect(
      (await attempt(to, '203.0.113.200', 'admin@example.test', PASSWORD)).response.status
    ).toBe(303)
  })

  test('an address a client writes itself is not believed', async () => {
    const direct = await start({ staticPasswords: accounts })
    try {
      const to = await form(direct.issuer)
      for (let i = 0; i < ADDRESS_LIMIT; i++)
        await attempt(to, `192.0.2.${i + 1}`, `guess${i}@example.test`, 'nope')
      // No proxy is trusted, so every attempt was the peer's, whatever it claimed.
      expect(
        (await attempt(to, '192.0.2.99', 'admin@example.test', PASSWORD)).response.status
      ).toBe(429)
    } finally {
      direct.stop()
    }
  })

  test('the address is the one the trusted proxies were given, read from the right', async () => {
    const to = await form()
    for (let i = 0; i < ADDRESS_LIMIT; i++)
      await post(
        to,
        { login: `x${i}@example.test`, password: 'nope' },
        // The client wrote the first address; the edge appended the second.
        { 'X-Forwarded-For': `10.9.9.${i}, 198.51.100.77` }
      )
    const stopped = await post(
      to,
      { login: 'admin@example.test', password: PASSWORD },
      { 'X-Forwarded-For': '10.0.0.1, 198.51.100.77' }
    )
    expect(stopped.response.status).toBe(429)
  })
})

describe('the log', () => {
  const lines: Record<string, unknown>[] = []
  const spy = spyOn(console, 'log').mockImplementation((line: string) => {
    lines.push(JSON.parse(line))
  })
  const environment = process.env.NODE_ENV
  afterEach(() => {
    process.env.NODE_ENV = environment
    lines.length = 0
  })
  afterAll(() => spy.mockRestore())

  test('records each failure, with the account and the address, and never a password', async () => {
    const to = await form()
    process.env.NODE_ENV = 'production'
    await attempt(to, '198.51.100.40', 'admin@example.test', 'wrong')
    await attempt(to, '198.51.100.40', 'nobody@example.test', 'wrong')
    await attempt(to, '198.51.100.40', 'my secret password', 'wrong')
    await attempt(to, '198.51.100.40', 'admin@example.test', PASSWORD)
    expect(lines.map(({ time: _, ...line }) => line)).toEqual([
      {
        msg: 'sign-in refused',
        account: 'admin@example.test',
        address: '198.51.100.40',
        reason: 'wrong password',
      },
      {
        msg: 'sign-in refused',
        account: 'nobody@example.test',
        address: '198.51.100.40',
        reason: 'no such account',
      },
      {
        msg: 'sign-in refused',
        account: '(not an address)',
        address: '198.51.100.40',
        reason: 'no such account',
      },
      {
        msg: 'signed in',
        email: 'admin@example.test',
        connector: 'local',
        client: 'platform-console',
        device: false,
        address: '198.51.100.40',
      },
    ])
  })
})

test('wrong device codes count against the address too', async () => {
  for (let i = 0; i < ADDRESS_LIMIT; i++) {
    const { response, html } = await post(
      `${idp.issuer}/device`,
      { user_code: 'BBBB-BBBB' },
      { 'X-Forwarded-For': '198.51.100.60' }
    )
    expect(response.status).toBe(200)
    expect(html).toContain('BBBB-BBBB')
  }
  const stopped = await post(
    `${idp.issuer}/device`,
    { user_code: 'BBBB-BBBB' },
    { 'X-Forwarded-For': '198.51.100.60' }
  )
  expect(stopped.response.status).toBe(429)
})

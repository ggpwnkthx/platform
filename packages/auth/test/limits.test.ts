/**
 * The front door: failed sign-ins are counted by address and by the account they were tried
 * against from that address, past a limit they are refused before the password is checked,
 * and every one is logged.
 */
import { afterAll, afterEach, describe, expect, spyOn, test } from 'bun:test'
import { ADDRESS_LIMIT, LOGIN_LIMIT } from '../src/server/state.ts'
import { answer, HASH, PASSWORD, shown, start, visit } from './helpers.ts'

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

/** The password page the client is to draw, for a fresh sign-in. */
async function form(issuer = idp.issuer) {
  const first = await visit(
    `${issuer}/auth?client_id=platform-console&redirect_uri=https%3A%2F%2Fapp.example.test%2F&response_type=code&scope=openid&code_challenge=x&code_challenge_method=S256`
  )
  const { handle, state } = await shown(issuer, first.location)
  return { handle, action: (state as { action: string }).action }
}
const attempt = (to: string, from: string, login: string, password: string) =>
  answer(to, { login, password }, { 'X-Forwarded-For': from })

describe('failed password sign-ins', () => {
  test('one address is stopped past its limit, even with the right password', async () => {
    const to = await form()
    for (let i = 0; i < ADDRESS_LIMIT; i++) {
      const { response } = await attempt(
        to.action,
        '198.51.100.1',
        `guess${i}@example.test`,
        'nope'
      )
      expect(response.status).toBe(200)
    }
    const stopped = await attempt(to.action, '198.51.100.1', 'admin@example.test', PASSWORD)
    expect(stopped.response.status).toBe(429)
    expect(Number(stopped.response.headers.get('retry-after'))).toBeGreaterThan(800)
    // The answer says why, in the client's own words.
    expect(stopped.result.message).toContain('Too many failed attempts')
    // Another address is not.
    const other = await attempt(to.action, '198.51.100.2', 'admin@example.test', PASSWORD)
    expect(other.response.status).toBe(200)
    expect(other.result.ok).toBe(true)
  })

  test('one account is stopped past its limit from one address, and not from another', async () => {
    const to = await form()
    for (let i = 0; i < LOGIN_LIMIT; i++)
      expect(
        (await attempt(to.action, '203.0.113.1', 'Bob@Example.test', 'nope')).response.status
      ).toBe(200)
    const stopped = await attempt(to.action, '203.0.113.1', 'bob@example.test', PASSWORD)
    expect(stopped.response.status).toBe(429)
    // The account next to it is not, from the address that was stopped.
    const other = await attempt(to.action, '203.0.113.1', 'admin@example.test', PASSWORD)
    expect(other.result.ok).toBe(true)
    // Nor is the person who owns it, from where they are: another's guesses are not theirs.
    const own = await attempt(to.action, '203.0.113.2', 'bob@example.test', PASSWORD)
    expect(own.result.ok).toBe(true)
  })

  test('an address a client writes itself is not believed', async () => {
    const direct = await start({ staticPasswords: accounts })
    try {
      const to = await form(direct.issuer)
      for (let i = 0; i < ADDRESS_LIMIT; i++)
        await attempt(to.action, `192.0.2.${i + 1}`, `guess${i}@example.test`, 'nope')
      // No proxy is trusted, so every attempt was the peer's, whatever it claimed.
      expect(
        (await attempt(to.action, '192.0.2.99', 'admin@example.test', PASSWORD)).response.status
      ).toBe(429)
    } finally {
      direct.stop()
    }
  })

  test('the address is the one the trusted proxies were given, read from the right', async () => {
    const to = await form()
    for (let i = 0; i < ADDRESS_LIMIT; i++)
      await answer(
        to.action,
        { login: `x${i}@example.test`, password: 'nope' },
        // The client wrote the first address; the edge appended the second.
        { 'X-Forwarded-For': `10.9.9.${i}, 198.51.100.77` }
      )
    const stopped = await answer(
      to.action,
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
    await attempt(to.action, '198.51.100.40', 'admin@example.test', 'wrong')
    await attempt(to.action, '198.51.100.40', 'nobody@example.test', 'wrong')
    await attempt(to.action, '198.51.100.40', 'my secret password', 'wrong')
    await attempt(to.action, '198.51.100.40', 'admin@example.test', PASSWORD)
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
  const page = async () => {
    const first = await visit(`${idp.issuer}/device`)
    const { state } = await shown(idp.issuer, first.location)
    return state as { action: string }
  }
  const to = await page()
  for (let i = 0; i < ADDRESS_LIMIT; i++) {
    const { response } = await answer(
      to.action,
      { user_code: 'BBBB-BBBB' },
      { 'X-Forwarded-For': '198.51.100.60' }
    )
    expect(response.status).toBe(200)
  }
  const stopped = await answer(
    to.action,
    { user_code: 'BBBB-BBBB' },
    { 'X-Forwarded-For': '198.51.100.60' }
  )
  expect(stopped.response.status).toBe(429)
})

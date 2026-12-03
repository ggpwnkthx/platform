import { expect, test } from 'bun:test'
import { forget, keep, type Kept, remembered, type Store } from '../src/session/kept.ts'

/**
 * The sign-in that is kept in the browser, so that a page loaded again does not end it.
 *
 * The store is the browser's own session storage, which is not there in a test: it is a
 * thing of its own here, so that what is kept, and what is forgotten, can be looked at.
 */
class Memory implements Store {
  readonly items = new Map<string, string>()
  getItem(key: string) {
    return this.items.get(key) ?? null
  }
  setItem(key: string, value: string) {
    this.items.set(key, value)
  }
  removeItem(key: string) {
    this.items.delete(key)
  }
}

/** A token as the issuer signs it: the payload is read, the signature is not. */
const token = (claims: Record<string, unknown>) =>
  `eyJhbGciOiJSUzI1NiJ9.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.signature`

const config = { issuer: 'https://idp.example.test', clientId: 'platform-console', claim: 'email' }
const good = (over: Record<string, unknown> = {}) =>
  token({
    iss: config.issuer,
    aud: config.clientId,
    exp: Math.floor(Date.now() / 1000) + 3600,
    email: 'ada@example.test',
    ...over,
  })

test('the sign-in that is kept is the one that is taken up again', () => {
  const store = new Memory()
  keep(store, good(), 'ada@example.test')
  const kept = remembered(store, config)
  expect(kept?.role).toBe('ada@example.test')
  expect(kept?.token).toBe(good())
})

test('a sign-in that is kept is forgotten when it is no good', () => {
  const cases: [string, Kept][] = [
    ['the token has ended', { token: good({ exp: 1 }), role: 'ada@example.test' }],
    [
      'the token is of another issuer',
      { token: good({ iss: 'https://elsewhere.test' }), role: 'ada@example.test' },
    ],
    [
      'the token is for another client',
      { token: good({ aud: 'another-client' }), role: 'ada@example.test' },
    ],
    [
      'the token names another role',
      { token: good({ email: 'bob@example.test' }), role: 'ada@example.test' },
    ],
  ]
  for (const [what, kept] of cases) {
    const store = new Memory()
    keep(store, kept.token, kept.role)
    expect(remembered(store, config)).toBeNull()
    // It is gone, so the next page load does not try it again.
    expect(store.items.size).toBe(0)
    expect(what).toBeTruthy()
  }
})

test('what is not a sign-in is nothing, and is forgotten', () => {
  const store = new Memory()
  store.setItem('platform.kept', 'not json')
  expect(remembered(store, config)).toBeNull()
  expect(store.items.size).toBe(0)
  store.setItem('platform.kept', JSON.stringify({ token: 42 }))
  expect(remembered(store, config)).toBeNull()
  expect(store.items.size).toBe(0)
})

test('the reader ends the sign-in, and it is kept no longer', () => {
  const store = new Memory()
  keep(store, good(), 'ada@example.test')
  forget(store)
  expect(remembered(store, config)).toBeNull()
  expect(store.items.size).toBe(0)
})

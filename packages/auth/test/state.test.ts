/**
 * What the issuer holds in memory while people sign in: a store that is full refuses rather
 * than forget what is live, and a tally that keeps a key waiting until its oldest counted
 * event has left the window.
 */
import { describe, expect, test } from 'bun:test'
import { Expiring, Tally } from '../src/server/state.ts'

const live = () => ({ expires: Date.now() + 60_000 })
const ended = () => ({ expires: Date.now() - 700_000 })

describe('what is in flight', () => {
  test('is never forgotten to make room for another', () => {
    const store = new Expiring<{ expires: number }>(2)
    expect(store.set('a', live())).toBe(true)
    expect(store.set('b', live())).toBe(true)
    // Full, and nothing in it has ended: the third is refused, and the first two are there.
    expect(store.set('c', live())).toBe(false)
    expect(store.get('a')).toBeDefined()
    expect(store.get('b')).toBeDefined()
    expect(store.get('c')).toBeUndefined()
  })

  test('makes way for what has ended', () => {
    const store = new Expiring<{ expires: number }>(2)
    store.set('a', ended())
    store.set('b', ended())
    expect(store.set('c', live())).toBe(true)
    expect(store.peek('a')).toBeUndefined()
    expect(store.get('c')).toBeDefined()
  })

  test('is read while it lives, and for ten minutes after', () => {
    const store = new Expiring<{ expires: number }>()
    store.set('a', { expires: Date.now() - 60_000 })
    expect(store.get('a')).toBeUndefined()
    expect(store.peek('a')).toBeDefined()
  })
})

describe('a tally', () => {
  test('keeps a key waiting until its oldest counted event leaves', () => {
    const tally = new Tally(2, 1000)
    tally.add('a')
    expect(tally.wait('a')).toBe(0)
    tally.add('a')
    expect(tally.wait('a')).toBeGreaterThan(0)
    // Another key is not kept waiting by it, until it has its own two.
    expect(tally.wait('b')).toBe(0)
    tally.add('b')
    tally.add('b')
    expect(tally.wait('b')).toBeGreaterThan(0)
  })

  test('forgets a key whose events have all left', async () => {
    const tally = new Tally(1, 1)
    tally.add('a')
    await Bun.sleep(5)
    expect(tally.wait('a')).toBe(0)
    tally.sweep()
    tally.add('a')
    expect(tally.wait('a')).toBeGreaterThan(0)
  })
})

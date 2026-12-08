import { beforeEach, expect, test } from 'bun:test'
import type { Result } from '@platform/core'
import { arrangementOf, momentOf, settings, type Shelf, zone } from '../src/session/settings.ts'

/**
 * The reader's settings as the page holds them: read when they sign in, in force as they
 * are chosen, and written a moment after. The database is a thing of its own here — a map
 * that answers the three statements a setting is read, kept and forgotten with — so that
 * what was written, and for whom, can be looked at.
 */
function database(kept: Record<string, unknown> = {}) {
  const said: string[] = []
  const answer = (rows: unknown[] = []): Result =>
    ({ rows, fields: [], command: '', rowCount: rows.length }) as Result
  return {
    kept,
    said,
    async query(text: string, params: unknown[] = []) {
      said.push(text)
      if (text.startsWith('SELECT'))
        return answer(Object.entries(kept).map(([name, value]) => ({ name, value })))
      if (text.startsWith('INSERT')) kept[String(params[0])] = JSON.parse(String(params[1]))
      else if (text.startsWith('DELETE')) delete kept[String(params[0])]
      return answer()
    },
  } as { kept: Record<string, unknown>; said: string[]; query: never }
}

/** A browser's storage, with what it kept before the database kept it. */
function shelf(items: Record<string, string>): Shelf & { items: Map<string, string> } {
  const map = new Map(Object.entries(items))
  return {
    items: map,
    get length() {
      return map.size
    },
    key: (at) => [...map.keys()][at] ?? null,
    getItem: (key) => map.get(key) ?? null,
    removeItem: (key) => void map.delete(key),
  }
}

beforeEach(() => settings.clear())

test('a choice is in force at once, and written once though it was made many times', async () => {
  const db = database({ scheme: 'dark' })
  await settings.load(db, 'alice', null)
  expect(settings.get('scheme')).toBe('dark')
  for (const width of [100, 110, 120])
    settings.set(arrangementOf('role'), [{ column: 'name', width }])
  expect(settings.get(arrangementOf('role'))).toEqual([{ column: 'name', width: 120 }])
  expect(db.kept['records.role']).toBeUndefined()
  await settings.flush()
  expect(db.kept['records.role']).toEqual([{ column: 'name', width: 120 }])
  expect(db.said.filter((text) => text.startsWith('INSERT'))).toHaveLength(1)
})

test('a choice that is taken back is forgotten by the database too', async () => {
  const db = database({ timeZone: 'Asia/Tokyo' })
  await settings.load(db, 'alice', null)
  expect(zone()).toBe('Asia/Tokyo')
  settings.set('timeZone', undefined)
  expect(zone()).toBe('')
  await settings.flush()
  expect(db.kept).toEqual({})
})

test('signing out writes what waited, and leaves nothing for the next person', async () => {
  const hers = database()
  await settings.load(hers, 'alice', null)
  settings.set('scheme', 'dark')
  settings.clear()
  expect(settings.get('scheme')).toBeUndefined()
  await Promise.resolve()
  expect(hers.kept).toEqual({ scheme: 'dark' })
  const his = database()
  await settings.load(his, 'bob', null)
  expect(settings.all()).toEqual({})
  await settings.flush()
  expect(his.kept).toEqual({})
})

test('a sign-in that is renewed keeps the choice that was not written yet', async () => {
  const before = database({ scheme: 'light', timeZone: 'UTC' })
  await settings.load(before, 'alice', null)
  settings.set('scheme', 'dark')
  settings.set('timeZone', undefined)
  // The renewed sign-in reads what the database holds, which is not yet what was chosen.
  const after = database({ scheme: 'light', timeZone: 'UTC' })
  await settings.load(after, 'alice', null)
  expect(settings.all()).toEqual({ scheme: 'dark' })
  await settings.flush()
  expect(after.kept).toEqual({ scheme: 'dark' })
})

test("what this browser kept of a list's columns becomes the reader's, once", async () => {
  const db = database({ 'records.role': [{ column: 'name' }] })
  const browser = shelf({
    'platform.records.role': JSON.stringify([{ column: 'login' }]),
    'platform.records.table': JSON.stringify([{ column: 'size', width: 90 }]),
    'platform.records.broken': '{',
    'mantine-color-scheme-value': 'dark',
  })
  await settings.load(db, 'alice', browser)
  // Their own arrangement stands; the one they had none of is brought along.
  expect(settings.get('records.role')).toEqual([{ column: 'name' }])
  expect(settings.get('records.table')).toEqual([{ column: 'size', width: 90 }])
  await settings.flush()
  expect(db.kept['records.table']).toEqual([{ column: 'size', width: 90 }])
  expect([...browser.items.keys()].filter((key) => key.startsWith('platform.records.'))).toEqual([
    'platform.records.broken',
  ])
  expect(browser.items.has('mantine-color-scheme-value')).toBe(true)
})

test('a refused write is told, and the choice stays for the visit', async () => {
  const told: unknown[] = []
  settings.onRefused((error) => told.push(error))
  const refusing = {
    query: async (text: string) => {
      if (text.startsWith('SELECT')) return { rows: [], fields: [], command: '', rowCount: 0 }
      throw new Error('cannot execute INSERT in a read-only transaction')
    },
  }
  await settings.load(refusing as never, 'alice', null)
  settings.set('scheme', 'dark')
  await settings.flush()
  expect(told).toHaveLength(1)
  expect(settings.get('scheme')).toBe('dark')
  settings.onRefused(() => undefined)
})

test("a moment is written in the reader's zone, and in the browser's where the zone is unknown", async () => {
  await settings.load(database({ timeZone: 'Asia/Tokyo' }), 'alice', null)
  const moment = '2026-01-01T00:00:00Z'
  expect(momentOf(moment)).toBe(
    new Date(moment).toLocaleString(undefined, { timeZone: 'Asia/Tokyo' })
  )
  await settings.load(database({ timeZone: 'Nowhere/Never' }), 'alice', null)
  expect(momentOf(moment)).toBe(new Date(moment).toLocaleString())
  expect(momentOf(null)).toBe('')
})

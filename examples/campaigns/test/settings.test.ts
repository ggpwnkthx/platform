/**
 * A person's settings against the example's database: each reads and writes their own, and
 * nobody — the administrator neither — reads or writes another's. The world is the example
 * installed in PostgreSQL in memory, as `world()` makes it.
 */
import { expect, test, setDefaultTimeout } from 'bun:test'
import { settingRemoveStatement, settingStatement, settingsOf, sqlState } from '@platform/core'
import { world, worldTimeout } from './world.ts'

// The world is installed in a PostgreSQL of its own: a test that does so is given the time it takes.
setDefaultTimeout(worldTimeout)

const alice = 'alice@example.com'
const bob = 'bob@example.com'
const admin = 'admin@example.com'

test('a setting is kept, written over and forgotten by the one who chose it', async () => {
  const { as } = await world()
  const db = await as(alice)
  expect(await settingsOf(db)).toEqual({})
  const keep = async (name: string, value: unknown) => {
    const { sql, parameters } = settingStatement(name, value)
    await db.query(sql, parameters)
  }
  await keep('scheme', 'dark')
  await keep('start', { page: 'table', schema: 'campaigns', table: 'contracts' })
  await keep('scheme', 'light')
  expect(await settingsOf(db)).toEqual({
    scheme: 'light',
    start: { page: 'table', schema: 'campaigns', table: 'contracts' },
  })
  const { sql, parameters } = settingRemoveStatement('scheme')
  await db.query(sql, parameters)
  expect(Object.keys(await settingsOf(db))).toEqual(['start'])
})

test("nobody reads another's settings, and nobody writes them", async () => {
  const { as } = await world()
  const hers = await as(alice)
  const { sql, parameters } = settingStatement('scheme', 'dark')
  await hers.query(sql, parameters)

  for (const other of [bob, admin]) {
    const db = await as(other)
    expect(await settingsOf(db)).toEqual({})
    expect((await db.query(`SELECT * FROM platform.settings`)).rows).toEqual([])
    // A row written in her name is refused by the policy, and hers is not there to change.
    const forged = db.query(
      `INSERT INTO platform.settings (role, name, value) VALUES ($1, 'scheme', '"light"')`,
      [alice]
    )
    expect(await forged.then(() => null, sqlState)).toBe('42501')
    expect((await db.query(`UPDATE platform.settings SET value = '"light"'`)).rowCount).toBe(0)
    expect((await db.query(`DELETE FROM platform.settings`)).rowCount).toBe(0)
  }
  // One's own setting is not handed to another either.
  const given = (await as(alice)).query(`UPDATE platform.settings SET role = $1`, [bob])
  expect(await given.then(() => null, sqlState)).toBe('42501')
  expect(await settingsOf(await as(alice))).toEqual({ scheme: 'dark' })
})

test('a person keeps two hundred settings, and a setting written again is not one more', async () => {
  const { as } = await world()
  const db = await as(alice)
  await db.query(
    `INSERT INTO platform.settings (name, value) SELECT 'records.' || n, '[]' FROM generate_series(1, 200) n`
  )
  const again = settingStatement('records.7', [{ column: 'name', width: 120 }])
  await db.query(again.sql, again.parameters)
  const more = settingStatement('scheme', 'dark')
  expect(await db.query(more.sql, more.parameters).then(() => null, sqlState)).toBe('23514')
  // What is too long to be a setting is refused as well.
  const long = settingStatement('records.7', 'x'.repeat(70_000))
  expect(await db.query(long.sql, long.parameters).then(() => null, sqlState)).toBe('23514')
})

test("a session is told the reader's time zone, and writes a moment in it", async () => {
  const { as } = await world()
  const db = await as(alice)
  await db.query(`SELECT set_config('TimeZone', $1, false)`, ['Asia/Tokyo'])
  const tokyo = await db.query<{ at: string }>(`SELECT '2026-01-01 00:00:00+00'::timestamptz AS at`)
  expect(tokyo.rows[0]?.at).toBe('2026-01-01 09:00:00+09')
  await db.query('RESET TimeZone')
})

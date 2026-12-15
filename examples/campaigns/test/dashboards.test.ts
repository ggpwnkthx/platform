/**
 * The dashboards against the example's database: whose a dashboard is, who it is shared
 * with, what a reader who may not read what it names is shown, and what a widget adds up
 * as each person. The world is the example installed in PostgreSQL in memory, as `world()`
 * makes it.
 *
 * The world is one session, so every read and write here names who is asking, and the
 * helpers below make that person the one who is asking each time.
 */
import { beforeAll, describe, expect, test, setDefaultTimeout } from 'bun:test'
import {
  type AggregateQuery,
  dashboardOf,
  dashboardRemoveStatement,
  dashboardsOf,
  dashboardStatement,
  dashboardUpdateStatement,
  metricName,
  readAggregate,
  sqlState,
} from '@platform/core'
import { world, worldTimeout } from './world.ts'

// The world is installed in a PostgreSQL of its own: a test that does so is given the time it takes.
setDefaultTimeout(worldTimeout)

const alice = 'alice@example.com'
const bob = 'bob@example.com'
const carol = 'carol@example.com'
const admin = 'admin@example.com'

type World = Awaited<ReturnType<typeof world>>
let w: World
beforeAll(async () => {
  w = await world()
})

type Statement = { sql: string; parameters: readonly unknown[] }

/** What a statement answers, as the person it is run as. */
const run = async (role: string, statement: Statement) =>
  (await w.as(role)).query(statement.sql, [...statement.parameters])

/** What a statement that writes is refused with as that person, or null where it ran. */
const refused = async (role: string, statement: Statement) => {
  try {
    await run(role, statement)
  } catch (error) {
    return sqlState(error)
  }
  return null
}

/** The id a dashboard is saved under, by the statement that saves it, as its maker. */
const save = async (role: string, draft: Parameters<typeof dashboardStatement>[0]) => {
  const { sql, parameters } = dashboardStatement(draft)
  const { rows } = await (await w.as(role)).query<{ id: string }>(sql, parameters)
  return rows[0]!.id
}

/** One dashboard, as that person is shown it. */
const read = async (role: string, id: string) => dashboardOf(await w.as(role), id)

/** The names of the dashboards that person is shown. */
const names = async (role: string) =>
  (await dashboardsOf(await w.as(role))).map((entry) => entry.name)

/** What the cluster's own administrator does. */
const superuser = async (sql: string) => (await w.root()).query(sql)

/** A widget of the objectives: grouped by currency, adding up the columns it is given. */
const objectives = { schema: 'campaigns', table: 'objectives' }
const widget = (...columns: string[]) => ({
  id: 'e4d1',
  name: 'Objectives by currency',
  kind: 'bar',
  relation: objectives,
  category: { column: 'currency' },
  metrics: columns.map((column) => ({ column, aggregate: 'sum' })),
})

/** A widget of one column of a table: what that column comes to. */
const ofTable = (schema: string, table: string, column: string) => ({
  id: 'e4d1',
  name: 'What it comes to',
  kind: 'stat',
  relation: { schema, table },
  metrics: [{ column, aggregate: 'sum' }],
})

describe('a dashboard, as each person', () => {
  test('is its maker’s, and holds what it was saved with', async () => {
    const id = await save(alice, {
      name: 'Northwind',
      notes: 'What the objectives come to.',
      definition: { widgets: [widget('budget')] },
    })
    const kept = await read(alice, id)
    expect(kept).toMatchObject({
      id,
      name: 'Northwind',
      notes: 'What the objectives come to.',
      shared_with: null,
      created_by: alice,
      version: 1,
    })
    expect(kept?.definition).toEqual({ widgets: [widget('budget')] })
    // A list is read without what the dashboards hold.
    expect(await dashboardsOf(await w.as(alice))).toContainEqual({
      id,
      name: 'Northwind',
      notes: 'What the objectives come to.',
      shared_with: null,
      created_by: alice,
      version: 1,
    })
    // Nobody else is shown it, and nobody else may write it.
    for (const other of [bob, carol]) {
      expect(await read(other, id)).toBeNull()
      expect(await names(other)).not.toContain('Northwind')
      expect(await run(other, dashboardUpdateStatement(id, 1, { name: 'Theirs' }))).toMatchObject({
        rowCount: 0,
      })
    }
    // An operator sees every dashboard, whoever made it.
    expect((await read(admin, id))?.name).toBe('Northwind')
  })

  test('is read by the members of a role it is shared with', async () => {
    const id = await save(alice, { name: 'For planners' })
    // She is a planner, and may share it with the planners.
    const shared = dashboardUpdateStatement(id, 1, {
      name: 'For planners',
      shared_with: 'planners',
    })
    expect(await run(alice, shared)).toMatchObject({ rowCount: 1 })
    expect((await read(bob, id))?.shared_with).toBe('planners')
    // Carol is a viewer, and is shown nothing of it.
    expect(await read(carol, id)).toBeNull()
  })

  test('may be shared with a role only by its members, and with the world only by an operator', async () => {
    // She is a planner, and no operator.
    expect(
      await refused(alice, dashboardStatement({ name: 'For viewers', shared_with: 'viewers' }))
    ).toBe('42501')
    for (const group of ['public', 'platform_users', 'platform_admins'])
      expect(
        await refused(alice, dashboardStatement({ name: `For ${group}`, shared_with: group }))
      ).toBe('42501')
    // A role that is not there is nobody's.
    expect(
      await refused(alice, dashboardStatement({ name: 'For nobody', shared_with: 'gone' }))
    ).toBe('42501')
    // The operator may share with the world, and with a role they are no member of.
    const open = await save(admin, { name: 'For everyone', shared_with: 'public' })
    expect((await read(carol, open))?.name).toBe('For everyone')
    // A maker may take a sharing away, but may not publish what they made.
    const hers = await save(alice, { name: 'Hers to share', shared_with: 'planners' })
    const publish = dashboardUpdateStatement(hers, 1, {
      name: 'Hers to share',
      shared_with: 'public',
    })
    expect(await refused(alice, publish)).toBe('42501')
    const unshare = dashboardUpdateStatement(hers, 1, { name: 'Hers to share' })
    expect(await run(alice, unshare)).toMatchObject({ rowCount: 1 })
    expect(await read(bob, hers)).toBeNull()
  })

  test('is not shown to a reader who may not read a column it names', async () => {
    // The operator makes these: a viewer reads the objectives but their commercial terms,
    // cpm and budget, and only an operator may share with the viewers.
    await save(admin, {
      name: 'The terms',
      shared_with: 'viewers',
      definition: { widgets: [widget('budget')] },
    })
    await save(admin, {
      name: 'What is owed',
      shared_with: 'viewers',
      definition: { widgets: [widget('impressions_owed')] },
    })
    const carols = await names(carol)
    expect(carols).toContain('What is owed')
    expect(carols).not.toContain('The terms')
    // Nor is a column named anywhere else in it: a word a reader may not read is not theirs.
    const smuggled = await save(admin, {
      name: 'Smuggled',
      shared_with: 'viewers',
      definition: {
        widgets: [
          {
            ...widget('impressions_owed'),
            filter: {
              groups: [{ any: false, conditions: [{ column: 'name', op: 'eq', value: 'budget' }] }],
            },
          },
        ],
      },
    })
    expect(await read(carol, smuggled)).toBeNull()
    // Nor is a dashboard of a table that is gone. Its maker and an operator still see it.
    await superuser(`CREATE SCHEMA gone`)
    await superuser(`CREATE TABLE gone.t (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), a int)`)
    await superuser(`GRANT USAGE ON SCHEMA gone TO platform_users`)
    await superuser(`GRANT SELECT ON gone.t TO platform_users`)
    const dropped = await save(alice, {
      name: 'Of a table',
      shared_with: 'planners',
      definition: { widgets: [ofTable('gone', 't', 'a')] },
    })
    expect((await read(bob, dropped))?.name).toBe('Of a table')
    await superuser(`DROP SCHEMA gone CASCADE`)
    expect(await read(bob, dropped)).toBeNull()
    expect((await read(alice, dropped))?.name).toBe('Of a table')
    expect((await read(admin, dropped))?.name).toBe('Of a table')
  })

  test('is still its maker’s when they may no longer read what it names, so that it may be mended', async () => {
    await superuser(`CREATE SCHEMA lost`)
    await superuser(
      `CREATE TABLE lost.t (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), a int, b int)`
    )
    await superuser(`GRANT USAGE ON SCHEMA lost TO platform_users`)
    await superuser(`GRANT SELECT (id, a, b) ON lost.t TO planners`)
    const id = await save(alice, {
      name: 'To mend',
      shared_with: 'planners',
      definition: { widgets: [ofTable('lost', 't', 'b')] },
    })
    expect((await read(bob, id))?.name).toBe('To mend')
    await superuser(`REVOKE SELECT (b) ON lost.t FROM planners`)
    // No planner reads b now, so no planner but its maker is shown the dashboard.
    expect(await read(bob, id)).toBeNull()
    expect((await read(alice, id))?.name).toBe('To mend')
    // Mending it needs no right on the column it named.
    const mended = dashboardUpdateStatement(id, 1, {
      name: 'Mended',
      shared_with: 'planners',
      definition: { widgets: [ofTable('lost', 't', 'a')] },
    })
    expect(await run(alice, mended)).toMatchObject({ rowCount: 1 })
    expect((await read(bob, id))?.name).toBe('Mended')
    await superuser(`DROP SCHEMA lost CASCADE`)
  })

  test('is changed and taken away under the version the reader saw', async () => {
    const id = await save(alice, { name: 'First' })
    const change = dashboardUpdateStatement(id, 1, { name: 'Second' })
    expect(await run(alice, change)).toMatchObject({ rowCount: 1 })
    expect(await read(alice, id)).toMatchObject({ name: 'Second', version: 2 })
    // The same change again changes nothing: the row is not at the version it was read at.
    expect(await run(alice, change)).toMatchObject({ rowCount: 0 })
    expect(await run(alice, dashboardRemoveStatement(id, 1))).toMatchObject({ rowCount: 0 })
    expect(await run(alice, dashboardRemoveStatement(id, 2))).toMatchObject({ rowCount: 1 })
    expect(await read(alice, id)).toBeNull()
  })

  test('is kept to fifty of one maker, under a name of their own, and no larger than a definition may be', async () => {
    // A name of hers meets nobody else's, and a second of her own is refused.
    expect(await save(alice, { name: 'Twice' })).toBeTruthy()
    expect(await refused(alice, dashboardStatement({ name: 'Twice' }))).toBe('23505')
    // The same name is another maker's to use.
    expect(await save(bob, { name: 'Twice' })).toBeTruthy()
    for (let n = 2; n <= 50; n++) await save(bob, { name: `Dashboard ${n}` })
    expect(await refused(bob, dashboardStatement({ name: 'One too many' }))).toBe('23514')
    // What is too large to be a definition, or is not one, is refused as well.
    const large = { widgets: [{ ...widget('budget'), name: 'x'.repeat(300_000) }] }
    expect(await refused(alice, dashboardStatement({ name: 'Too large', definition: large }))).toBe(
      '23514'
    )
    expect(
      await refused(alice, dashboardStatement({ name: 'Not a list', definition: { widgets: {} } }))
    ).toBe('23514')
    expect(
      await refused(alice, dashboardStatement({ name: 'Not an object', definition: [] }))
    ).toBe('23514')
  })
})

describe('what a widget adds up', () => {
  const asked = {
    schema: 'campaigns',
    table: 'objectives',
    category: 'name',
    metrics: [{ column: 'budget', aggregate: 'sum' }, { aggregate: 'count' }],
  } satisfies AggregateQuery

  test('is what PostgreSQL answers the reader, under their own row security', async () => {
    const { groups, more } = await readAggregate(await w.as(alice), {
      ...asked,
      sort: ['-sum_budget'],
    })
    expect(more).toBe(false)
    expect(groups).toEqual([
      { category: 'Quillon Furnishings Phoenix spring', sum_budget: '37500.00', count: 1 },
      { category: 'Hollis holiday appliance run', sum_budget: '22500.00', count: 1 },
      { category: 'Quillon Furnishings Portland trail', sum_budget: '14400.00', count: 1 },
      { category: 'Closets Portland remodel', sum_budget: '10237.50', count: 1 },
      { category: 'Summit Ridge Colorado clearance', sum_budget: '2925.00', count: 1 },
      { category: 'Tumbleweed trade-in test', sum_budget: null, count: 1 },
    ])
    // The same question, asked of a column the reader may not read, is refused by PostgreSQL.
    const carols = await w.as(carol)
    expect(await readAggregate(carols, asked).then(() => null, sqlState)).toBe('42501')
    // What she may read, she reads as far as her own rows go: three objectives, not six.
    const owed = await readAggregate(await w.as(carol), {
      ...asked,
      metrics: [{ column: 'impressions_owed', aggregate: 'sum' }, { aggregate: 'count' }],
      sort: ['category'],
    })
    expect(owed.groups).toEqual([
      { category: 'Hollis holiday appliance run', sum_impressions_owed: '1500000', count: 1 },
      { category: 'Summit Ridge Colorado clearance', sum_impressions_owed: '300000', count: 1 },
      { category: 'Tumbleweed trade-in test', sum_impressions_owed: '500000', count: 1 },
    ])
  })

  test('is narrowed by the filter, split by a series, and ordered as asked', async () => {
    const quillon = await readAggregate(await w.as(alice), {
      ...asked,
      filter: {
        groups: [
          { any: false, conditions: [{ column: 'name', op: 'contains', value: 'Quillon' }] },
        ],
      },
      sort: ['category'],
    })
    expect(quillon.groups).toEqual([
      { category: 'Quillon Furnishings Phoenix spring', sum_budget: '37500.00', count: 1 },
      { category: 'Quillon Furnishings Portland trail', sum_budget: '14400.00', count: 1 },
    ])
    // Split by when the budget recurs, the four objectives that recur on no schedule are of
    // no series, and are left out as a group with no key is.
    const split = await readAggregate(await w.as(alice), {
      ...asked,
      category: 'periodicity',
      series: 'name',
      metrics: [{ aggregate: 'count' }],
      sort: ['category', 'series'],
    })
    expect(split.groups).toEqual([
      { category: '0 0 * * 1', series: 'Closets Portland remodel', count: 1 },
      { category: '0 0 1 * *', series: 'Quillon Furnishings Phoenix spring', count: 1 },
    ])
  })

  test('is one row where nothing is grouped, and no more rows than it is asked for', async () => {
    const total = await readAggregate(await w.as(alice), {
      schema: 'campaigns',
      table: 'objectives',
      metrics: [{ column: 'budget', aggregate: 'sum' }, { aggregate: 'count' }],
    })
    expect(total.groups).toEqual([{ sum_budget: '87562.50', count: 6 }])
    const first = await readAggregate(await w.as(alice), { ...asked, sort: ['category'] }, 2)
    expect(first.groups.map((group) => group.category)).toEqual([
      'Closets Portland remodel',
      'Hollis holiday appliance run',
    ])
    expect(first.more).toBe(true)
  })

  test('is answered under a name of its own', () => {
    expect(metricName({ aggregate: 'count' })).toBe('count')
    expect(metricName({ column: 'budget', aggregate: 'avg' })).toBe('avg_budget')
  })
})

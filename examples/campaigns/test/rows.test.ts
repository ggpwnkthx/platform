// The rows of the campaigns example, read the way the interface reads them: the columns, the
// filters, the groups, and the rows that stand on a row.

import { beforeAll, describe, expect, test, setDefaultTimeout } from 'bun:test'
import {
  answers,
  batches,
  catalog,
  type Catalog,
  type Condition,
  countRows,
  furtherReaches,
  type Db,
  insertWithLinksStatement,
  joinsOf,
  linkedRows,
  pointingRows,
  readGroups,
  reachesOf,
  type Result,
  rowsStatement,
  selectRows,
  tableColumns,
  transaction,
} from '@platform/core'
import { world, worldTimeout } from './world.ts'

// The world is installed in a PostgreSQL of its own: a test that does so is given the time it takes.
setDefaultTimeout(worldTimeout)

let w: Awaited<ReturnType<typeof world>>
let alice: Db
let seen: Catalog
beforeAll(async () => {
  w = await world()
  alice = await w.as('alice@example.com')
  seen = await catalog(alice)
})
const columnsOf = (table: string, schema = 'campaigns') => tableColumns(seen, schema, table)
const rowsOf = async (
  table: string,
  extra: Partial<Parameters<typeof selectRows>[1]> = {},
  schema = 'campaigns'
) => {
  const columns = columnsOf(table, schema)
  return selectRows(alice, {
    schema,
    table,
    columns: columns.filter((c) => c.column?.can_select).map((c) => c.name),
    reaches: reachesOf(seen, columns),
    further: furtherReaches(seen),
    limit: 100,
    ...extra,
  })
}
/** The rows whose relation answers a condition of the rows it reaches, by their own columns. */
const reached = (
  table: string,
  column: string,
  op: 'has_any' | 'has_none' | 'has_all',
  where: Condition,
  schema = 'campaigns'
) =>
  rowsOf(
    table,
    {
      filter: { groups: [{ any: false, conditions: [{ column, op, value: null, where }] }] },
    },
    schema
  )

describe('a table’s columns, as the interface meets them', () => {
  test('a join table is a link, its own column is what the link carries, and two to one table are told apart', () => {
    const tags = joinsOf(seen, 'audiences', 'audiences').find((j) => j.table === 'audience_tags')!
    expect(tags.payload).toEqual(['position'])
    const links = columnsOf('markets', 'places')
      .filter((c) => c.link?.kind === 'links')
      .map((c) => [c.name, c.label])
    expect(links).toEqual([
      ['market_competitors', 'Market competitors'],
      ['market_owned', 'Market owned'],
    ])
    expect(columnsOf('contracts').find((c) => c.name === 'tenants')?.link?.path.table).toBe(
      'contract_tenants'
    )
  })

  test('the rows that point at a row are its children, and a column is labelled in words', () => {
    const objective = columnsOf('objectives')
    expect(
      columnsOf('contracts').find((c) => c.link?.kind === 'children' && c.name === 'objectives')
    ).toBeDefined()
    expect(objective.find((c) => c.name === 'contract_id')?.label).toBe('Contract')
  })
})

describe('the rows of a table', () => {
  test('the search finds a row by the name of the row its key points at', async () => {
    const found = await rowsOf('objectives', {
      search: 'Hollis TV & Appliance',
      searchable: ['advertiser_id'],
    })
    expect(found.rows.map((r) => r.name)).toEqual(['Hollis holiday appliance run'])
  })

  test('a group of "any" asks one of its conditions, and two groups are both asked', async () => {
    const any = await rowsOf(
      'audiences',
      {
        filter: {
          groups: [
            {
              any: true,
              conditions: [
                { column: 'ttl_unit', op: 'eq', value: 'days' },
                { column: 'ttl_length', op: 'eq', value: 6 },
              ],
            },
          ],
        },
      },
      'audiences'
    )
    expect(any.total).toBe(2)
    const both = await rowsOf(
      'audiences',
      {
        filter: {
          groups: [
            { any: false, conditions: [{ column: 'ttl_unit', op: 'eq', value: 'months' }] },
            { any: false, conditions: [{ column: 'name', op: 'contains', value: 'Phoenix' }] },
          ],
        },
      },
      'audiences'
    )
    expect(both.rows.map((r) => r.name)).toEqual(['Phoenix new movers'])
  })

  test('a condition crosses a join table: the contracts that have a tenant', async () => {
    const northwind = (
      await alice.query<{ id: string }>(
        `SELECT id FROM campaigns.tenants WHERE role = 'tenant_northwind'`
      )
    ).rows[0]!.id
    const found = await rowsOf('contracts', {
      filter: {
        groups: [
          { any: false, conditions: [{ column: 'tenants', op: 'has_any', value: [northwind] }] },
        ],
      },
    })
    expect(found.rows.map((r) => r.label).sort()).toEqual([
      'NW-2026-014 Quillon spring',
      'NW-2026-021 Closets Portland',
    ])
  })

  test('a condition asks of the rows a relation reaches, by their own columns', async () => {
    const northwind = { column: 'title', op: 'eq' as const, value: 'Northwind' }
    // One of the tenants it is linked to is Northwind, and none of them is.
    const held = await reached('contracts', 'tenants', 'has_any', northwind)
    expect(held.rows.map((r) => r.label).sort()).toEqual([
      'NW-2026-014 Quillon spring',
      'NW-2026-021 Closets Portland',
    ])
    const none = await reached('contracts', 'tenants', 'has_none', northwind)
    expect(none.rows.map((r) => r.label)).toEqual(['NWW-2026-003 Hollis holiday run'])
    // Every tenant it is linked to is Northwind: each of these contracts has one.
    const all = await reached('contracts', 'tenants', 'has_all', northwind)
    expect(all.rows.map((r) => r.label).sort()).toEqual([
      'NW-2026-014 Quillon spring',
      'NW-2026-021 Closets Portland',
    ])
    // The rows a relation reaches are the rows the reader may read of the other table: a
    // reader of another tenant reaches none of these.
    const bob = await w.as('bob@example.com')
    alice = bob
    expect((await reached('contracts', 'tenants', 'has_any', northwind)).rows).toEqual([])
    expect(
      (await reached('contracts', 'tenants', 'has_none', northwind)).rows.map((r) => r.label)
    ).toEqual(['CT-2026-101 Mattress launch'])
    alice = await w.as('alice@example.com')
  })

  test('every row it is linked to answers a condition, or none of them does', async () => {
    const among = { column: 'title', op: 'in' as const, value: ['sofa', 'families', 'in-market'] }
    // Every audience the reader may see has one of these three tags…
    const any = await reached('audiences', 'tags', 'has_any', among, 'audiences')
    expect(any.rows.map((r) => r.name).sort()).toEqual([
      'Bell Road appliance shoppers',
      'Colorado clearance shoppers',
      'Phoenix new movers',
      'Portland remodel households',
      'Quillon Furnishings store visitors',
      'Rent-to-own intenders',
    ])
    // …and one of them has nothing else.
    const all = await reached('audiences', 'tags', 'has_all', among, 'audiences')
    expect(all.rows.map((r) => r.name)).toEqual(['Quillon Furnishings store visitors'])
  })

  test('a relation of the rows reached is followed in turn, and a table back to itself', async () => {
    // A tenant points at its parent, a row of its own table: the two are told apart.
    const underNorthwind: Condition = {
      column: 'parent_id',
      op: 'has_any',
      value: null,
      where: { column: 'title', op: 'eq', value: 'Northwind' },
    }
    const tenants = await reached('tenants', 'parent_id', 'has_any', underNorthwind.where!)
    expect(tenants.rows.map((r) => r.title)).toEqual(['Northwind West'])
    // Two relations: the contracts of a tenant whose parent is Northwind.
    const contracts = await reached('contracts', 'tenants', 'has_any', underNorthwind)
    expect(contracts.rows.map((r) => r.label)).toEqual(['NWW-2026-003 Hollis holiday run'])
    // Three, the last of them the table the second reached: an objective's advertiser's
    // tenant's parent.
    const objectives = await reached('objectives', 'advertiser_id', 'has_any', {
      column: 'tenant_id',
      op: 'has_any',
      value: null,
      where: underNorthwind,
    })
    expect(objectives.rows.map((r) => r.name).sort()).toEqual([
      'Hollis holiday appliance run',
      'Summit Ridge Colorado clearance',
      'Tumbleweed trade-in test',
    ])
    // Links inside links: the tenants with a contract that has a Quillon objective.
    const linked = await reached('tenants', 'contracts', 'has_any', {
      column: 'objectives',
      op: 'has_any',
      value: null,
      where: { column: 'name', op: 'contains', value: 'Quillon' },
    })
    expect(linked.rows.map((r) => r.title)).toEqual(['Northwind'])
  })

  test('a condition follows three relations and no further, however it was written', async () => {
    // Round the ring of a tenant and its parent a fourth time: there is no end to it but this.
    const round = (times: number): Condition =>
      times
        ? { column: 'parent_id', op: 'has_any', value: null, where: round(times - 1) }
        : { column: 'title', op: 'eq', value: 'Northwind' }
    expect(
      (await rowsOf('tenants', { filter: { groups: [{ any: false, conditions: [round(3)] }] } }))
        .rows
    ).toEqual([])
    await expect(
      rowsOf('tenants', { filter: { groups: [{ any: false, conditions: [round(4)] }] } })
    ).rejects.toThrow('A filter follows 3 relations and no further')
  })

  test('a condition asks of the row a column points at', async () => {
    const quillon = { column: 'title', op: 'contains' as const, value: 'Quillon' }
    const found = await reached('objectives', 'advertiser_id', 'has_any', quillon)
    expect(found.rows.map((r) => r.name).sort()).toEqual([
      'Quillon Furnishings Phoenix spring',
      'Quillon Furnishings Portland trail',
    ])
    const none = await reached('objectives', 'advertiser_id', 'has_none', quillon)
    expect(none.rows.map((r) => r.name).sort()).toEqual([
      'Closets Portland remodel',
      'Hollis holiday appliance run',
      'Summit Ridge Colorado clearance',
      'Tumbleweed trade-in test',
    ])
  })

  test('PostgreSQL counts the groups under the reader’s own rights', async () => {
    const mine = await readGroups(alice, {
      schema: 'audiences',
      table: 'audiences',
      column: 'ttl_unit',
    })
    expect(mine).toEqual({
      groups: [
        { key: 'days', count: 1 },
        { key: 'months', count: 4 },
        { key: 'weeks', count: 1 },
      ],
      more: false,
    })
    const bob = await w.as('bob@example.com')
    expect(
      await readGroups(bob, {
        schema: 'audiences',
        table: 'audiences',
        column: 'ttl_unit',
      })
    ).toEqual({
      groups: [
        { key: 'months', count: 2 },
        { key: 'weeks', count: 1 },
      ],
      more: false,
    })
    // The groups are read as far as asked, in the order of their keys, and say there are more.
    expect(
      await readGroups(bob, { schema: 'audiences', table: 'audiences', column: 'ttl_unit' }, 1)
    ).toEqual({ groups: [{ key: 'months', count: 2 }], more: true })
    alice = await w.as('alice@example.com')
  })
})

describe('a long read, held to what a page holds', () => {
  const audiences = { schema: 'audiences', table: 'audiences' }

  test('the rows are counted as far as asked, and no further', async () => {
    const all = (await rowsOf('audiences', {}, 'audiences')).total
    expect(all).toBeGreaterThan(2)
    expect(await countRows(alice, audiences, 1000)).toEqual({ total: all, more: false })
    expect(await countRows(alice, audiences, all)).toEqual({ total: all, more: false })
    expect(await countRows(alice, audiences, 2)).toEqual({ total: 2, more: true })
    // The count is the filter's, as the rows are.
    const months = {
      groups: [
        { any: false, conditions: [{ column: 'ttl_unit', op: 'eq' as const, value: 'months' }] },
      ],
    }
    expect(await countRows(alice, { ...audiences, filter: months }, 1000)).toEqual({
      total: 4,
      more: false,
    })
  })

  test('every row of a read comes through a cursor, a batch at a time and in its order', async () => {
    const page = await rowsOf('audiences', { columns: ['name'], sort: ['name'] }, 'audiences')
    const statement = rowsStatement({ ...audiences, columns: ['name'], sort: ['name'] })
    expect(statement.sql).not.toMatch(/limit|offset/i)
    const sizes: number[] = []
    const names: unknown[] = []
    await transaction(alice, async () => {
      for await (const batch of batches(alice, statement.sql, statement.parameters, 2)) {
        sizes.push(batch.rows.length)
        names.push(...batch.rows.map((row) => row.name))
      }
    })
    expect(names).toEqual(page.rows.map((row) => row.name))
    expect(Math.max(...sizes)).toBe(2)
    // The cursor is closed after its rows: another is opened in the same transaction.
    await transaction(alice, async () => {
      for await (const _ of batches(alice, statement.sql, statement.parameters, 2)) break
      for await (const _ of batches(alice, statement.sql, statement.parameters, 2)) break
    })
  })

  test('the reader’s statement is answered with its first rows, and says there are more', async () => {
    const text = 'SELECT name FROM audiences.audiences ORDER BY name;'
    const undone = (read: Result[]) => read.some((result) => result.more)
    const [first] = await transaction(alice, () => answers(alice, text, 2), undone)
    expect(first!.rows).toHaveLength(2)
    expect(first!.more).toBe(true)
    expect(first!.fields.map((f) => f.name)).toEqual(['name'])
    const [whole] = await transaction(alice, () => answers(alice, text, 1000), undone)
    expect(whole!.more).toBe(false)
    expect(whole!.rows.slice(0, 2)).toEqual(first!.rows)
    // As many rows as the bound is not more than the bound.
    const [exact] = await transaction(alice, () => answers(alice, text, whole!.rows.length), undone)
    expect(exact!.more).toBe(false)
  })

  test('what a cursor does not read is run as it is written', async () => {
    const two = await transaction(alice, () => answers(alice, 'SELECT 1 AS a; SELECT 2 AS b', 10))
    expect(two.map((result) => result.rows)).toEqual([[{ a: 1 }], [{ b: 2 }]])
    // A statement that is wrong is refused as the reader wrote it, and the transaction with it.
    await expect(transaction(alice, () => answers(alice, 'SELEC 1', 10))).rejects.toMatchObject({
      code: '42601',
    })
    expect((await alice.query('SELECT 1 AS still')).rows).toEqual([{ still: 1 }])
  })

  test('a read that fails among its rows is refused, not run again', async () => {
    const text = 'SELECT 1 / (3 - n) AS x FROM generate_series(1, 5) AS n'
    await expect(transaction(alice, () => answers(alice, text, 10))).rejects.toMatchObject({
      code: '22012',
    })
  })
})

describe('links and the rows that stand on a row', () => {
  test('a row reads the rows it is linked to, with what each link carries', async () => {
    const audience = (
      await alice.query<{ id: string }>(
        `SELECT id FROM audiences.audiences WHERE name = 'Quillon Furnishings store visitors'`
      )
    ).rows[0]!.id
    const path = columnsOf('audiences', 'audiences').find((c) => c.name === 'tags')!.link!.path
    const tags = await linkedRows(alice, seen, path, audience)
    expect(tags.map((t) => [t.label, t.payload?.position])).toEqual([
      ['sofa', 0],
      ['families', 1],
      ['in-market', 2],
    ])
  })

  test('a row is made with its links in one statement', async () => {
    const tenant = (
      await alice.query<{ id: string }>(
        `SELECT id FROM campaigns.tenants WHERE role = 'tenant_northwind'`
      )
    ).rows[0]!.id
    const path = columnsOf('contracts').find((c) => c.name === 'tenants')!.link!.path
    const made = insertWithLinksStatement(
      'campaigns',
      'contracts',
      { label: 'Made with a tenant' },
      [{ path, ids: [tenant] }]
    )
    expect(made.sql).toStartWith('WITH new_row AS (INSERT INTO "campaigns"."contracts"')
    await transaction(alice, async () => void (await alice.query(made.sql, [...made.parameters])))
    const id = (
      await alice.query<{ id: string }>(
        `SELECT id FROM campaigns.contracts WHERE label = 'Made with a tenant'`
      )
    ).rows[0]!.id
    expect((await linkedRows(alice, seen, path, id)).map((one) => one.id)).toEqual([tenant])
  })

  test('what stands on a row: a contract’s objectives and contacts, and nothing it may not read', async () => {
    const id = (
      await alice.query<{ id: string }>(
        `SELECT id FROM campaigns.contracts WHERE label LIKE 'NW-%'`
      )
    ).rows[0]!.id
    const standing = await pointingRows(alice, seen, 'campaigns', 'contracts', id)
    expect(standing.map((p) => [p.table, p.rows.length]).sort()).toEqual([
      ['contract_contacts', 2],
      ['contract_tenants', 1],
      ['objectives', 2],
    ])
  })
})

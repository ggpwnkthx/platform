// The rows of the campaigns example, read the way the interface reads them: the columns, the
// filters, the groups, and the rows that stand on a row.

import { beforeAll, describe, expect, test, setDefaultTimeout } from 'bun:test'
import {
  catalog,
  type Catalog,
  type Db,
  insertWithLinksStatement,
  joinsOf,
  linkedRows,
  pointingRows,
  readGroups,
  reachesOf,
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
    limit: 100,
    ...extra,
  })
}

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

  test('PostgreSQL counts the groups under the reader’s own rights', async () => {
    const mine = await readGroups(alice, {
      schema: 'audiences',
      table: 'audiences',
      column: 'ttl_unit',
    })
    expect(mine).toEqual([
      { key: 'days', count: 1 },
      { key: 'months', count: 4 },
      { key: 'weeks', count: 1 },
    ])
    const bob = await w.as('bob@example.com')
    expect(
      await readGroups(bob, {
        schema: 'audiences',
        table: 'audiences',
        column: 'ttl_unit',
      })
    ).toEqual([
      { key: 'months', count: 2 },
      { key: 'weeks', count: 1 },
    ])
    alice = await w.as('alice@example.com')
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

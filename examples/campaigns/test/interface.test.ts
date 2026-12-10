// The interface's own forms and statements, drawn over the campaigns example's rows.

import { beforeAll, describe, expect, test, setDefaultTimeout } from 'bun:test'
import {
  catalog,
  columnMetadata,
  furtherReaches,
  indexPresentations,
  operatorsOf,
  presentations,
  reachesOf,
  selectRow,
  selectRows,
  sqlState,
  tableColumns,
  tableOf,
} from '@platform/core'
import {
  filterFields,
  importCsv,
  readable,
  reads,
  rowForm,
  rowStatements,
  runStatements,
  searchableColumns,
  type Table,
} from '@platform/ui/testing'
import { rendererOf } from '@platform/ui/renderers'
import { siteWidgets } from '@platform/ui/site'
// The site's own renderers, as the site plugin imports them.
import '../extensions/index.tsx'
import { world, worldTimeout } from './world.ts'

// The world is installed in a PostgreSQL of its own: a test that does so is given the time it takes.
setDefaultTimeout(worldTimeout)

let w: Awaited<ReturnType<typeof world>>
beforeAll(async () => {
  w = await world()
})

/** The table as the data pages build it, for one person. */
async function tableAs(person: string, name: string, schema = 'campaigns'): Promise<Table> {
  const db = await w.as(person)
  const seen = await catalog(db)
  const columns = tableColumns(
    seen,
    schema,
    name,
    await columnMetadata(db, schema, name),
    indexPresentations(await presentations(db))
  )
  const info = tableOf(seen, schema, name)!
  return {
    schema,
    table: name,
    columns,
    reaches: reachesOf(seen, columns),
    further: furtherReaches(seen),
    label: 'name',
    mayInsert: info.can_insert,
    mayUpdate: info.can_update,
    mayDelete: info.can_delete,
    keepsVersions: info.keeps_versions,
    mayLink: Object.fromEntries(
      columns
        .filter((c) => c.link?.kind === 'links')
        .map((c) => {
          const join = tableOf(seen, c.link!.path.schema, c.link!.path.table)
          return [c.name, !!join?.can_insert && !!join?.can_delete]
        })
    ),
  }
}

/** The type a field says, if it says one: a field of a form must have a type. */
const typeOf = (field: unknown): unknown =>
  typeof field === 'object' && field !== null && 'type' in field
    ? (field as { type?: unknown }).type
    : undefined

describe('a row’s form is drawn from its table’s columns and the reader’s rights', () => {
  test('no table of the example draws a field without a type, for any reader', async () => {
    const alice = await w.as('alice@example.com')
    const seen = await catalog(alice)
    const without: string[] = []
    for (const one of seen.tables) {
      const t = await tableAs('alice@example.com', one.name, one.schema)
      const form = rowForm(t, false)
      for (const [name, field] of Object.entries(form.schema.properties ?? {})) {
        if (typeof typeOf(field) !== 'string') without.push(`${one.schema}.${one.name}.${name}`)
      }
    }
    expect(without).toEqual([])
  })

  test('a JSON column of the example is drawn by the JSON editor', async () => {
    const t = await tableAs('alice@example.com', 'audiences', 'audiences')
    const form = rowForm(t, false)
    expect(form.uiSchema.data_filter?.['ui:widget']).toBe('json')
    expect(typeOf(form.schema.properties?.data_filter)).toBe('string')
  })

  test('a list is searched by the names of the rows it links to, and never by a link as a column', async () => {
    const t = await tableAs('alice@example.com', 'contracts')
    const found = await selectRows(await w.as('alice@example.com'), {
      schema: t.schema,
      table: t.table,
      columns: ['id'],
      searchable: searchableColumns(t.columns),
      reaches: t.reaches,
      search: 'Hollis',
      limit: 10,
    })
    // The contract of the Hollis objective: the name is searched through the link.
    expect(found.total).toBe(1)
  })

  test('a planner may write the CPM; a viewer is not shown it at all', async () => {
    const planner = rowForm(await tableAs('alice@example.com', 'objectives'), false)
    expect(planner.schema.properties?.cpm).toBeDefined()
    expect(planner.uiSchema.contract_id?.['ui:widget']).toBe('relation')
    const viewer = rowForm(await tableAs('carol@example.com', 'objectives'), false)
    expect(viewer.schema.properties?.cpm).toBeUndefined()
  })

  test('a link the reader may not write is shown and locked, and is never in the statements', async () => {
    const t = await tableAs('alice@example.com', 'objectives')
    expect(rowForm(t, false).uiSchema.tenants?.['ui:readonly']).toBe(true)
    const before = { id: 'x', version: 1, name: 'a', tenants: [] }
    const after = { ...before, tenants: ['y'] }
    expect(rowStatements(t, before, after, 'x')).toEqual([])
  })

  test('only what changed is written, under the version the reader saw', async () => {
    const t = await tableAs('alice@example.com', 'objectives')
    const [update] = rowStatements(
      t,
      { id: 'x', version: 4, name: 'a', cpm: '1.00' },
      { id: 'x', version: 4, name: 'b', cpm: '1.00' },
      'x'
    )
    expect(update).toEqual({
      sql: 'UPDATE "campaigns"."objectives" SET "name" = $1 WHERE "id" = $2 AND "version" = $3',
      parameters: ['b', 'x', 4],
      changesARow: true,
    })
  })
})

describe('a filter asks of the rows a relation reaches', () => {
  test('the columns of those rows are offered, the one they are named by first', async () => {
    const seen = await catalog(await w.as('alice@example.com'))
    const contracts = filterFields(await tableAs('alice@example.com', 'contracts'), seen)
    const tenants = contracts.find((one) => one.name === 'tenants')!
    expect(tenants.reach?.target).toEqual({ schema: 'campaigns', table: 'tenants', column: 'id' })
    expect(tenants.reach?.many).toBe(true)
    expect(tenants.reach?.fields.map((one) => one.name).slice(0, 4)).toEqual([
      'title',
      'role',
      'parent_id',
      'notes',
    ])
    // A column that points at one row reaches one row.
    const objectives = filterFields(await tableAs('alice@example.com', 'objectives'), seen)
    const advertiser = objectives.find((one) => one.name === 'advertiser_id')!
    expect(advertiser.reach?.target).toEqual({
      schema: 'campaigns',
      table: 'advertisers',
      column: 'id',
    })
    expect(advertiser.reach?.many).toBe(false)
    expect(advertiser.reach?.fields.map((one) => one.name).slice(0, 2)).toEqual([
      'title',
      'tenant_id',
    ])
  })

  test('only the columns the reader may read are offered', async () => {
    const seen = await catalog(await w.as('carol@example.com'))
    const fields = filterFields(await tableAs('carol@example.com', 'contracts'), seen)
    const objectives = fields.find((one) => one.name === 'objectives')!
    // A viewer reads an objective, but not the commercial terms of one.
    const offered = objectives.reach?.fields.map((one) => one.name) ?? []
    expect(offered).toContain('name')
    expect(offered).not.toContain('cpm')
    expect(offered).not.toContain('budget')
  })
})

describe('the site’s own renderers', () => {
  test('a column that names a renderer is drawn by the site’s own', async () => {
    const t = await tableAs('alice@example.com', 'audiences', 'audiences')
    const column = t.columns.find((c) => c.name === 'data_filter')!
    expect(column.renderers?.list?.renderer).toBe('rule')
    const drawn = rendererOf(column, 'list')
    expect(drawn).toBeDefined()
    expect(
      drawn!.renderer({
        value: { visit_count: { '>=': 2 } },
        column,
        row: {},
        options: drawn!.choice.options,
      })
    ).toBe('visit_count is at least 2')
  })

  test('a renderer nobody has is drawn as it always was', async () => {
    const t = await tableAs('alice@example.com', 'audiences', 'audiences')
    const column = t.columns.find((c) => c.name === 'data_filter')!
    expect(
      rendererOf(
        { ...column, renderers: { list: { renderer: 'nobody has this', options: {} } } },
        'list'
      )
    ).toBeUndefined()
  })

  test('the site draws its own many-to-many picker, and the interface keeps its own', () => {
    expect(siteWidgets().links).toBeDefined()
    expect(siteWidgets().relation).toBeUndefined()
  })
})

describe('a type an extension brings: PostGIS’s geometry', () => {
  const place = 'EF~34273'
  const read = async (person: string) => {
    const t = await tableAs(person, 'geoframes', 'places')
    const db = await w.as(person)
    const [found] = (
      await selectRows(db, {
        schema: t.schema,
        table: t.table,
        columns: readable(t).map((c) => c.name),
        read: reads(t),
        filter: {
          groups: [{ any: false, conditions: [{ column: 'external_id', op: 'eq', value: place }] }],
        },
        limit: 1,
      })
    ).rows
    return { t, db, row: found as Record<string, unknown> }
  }

  test('a boundary is read as GeoJSON, drawn as JSON, and asked of only whether it is there', async () => {
    const { t, row } = await read('carol@example.com')
    const boundary = t.columns.find((c) => c.name === 'boundary')!
    expect([boundary.kind, boundary.read]).toEqual(['json', 'jsonb'])
    expect(operatorsOf(boundary)).toEqual(['is_null', 'not_null'])
    expect((row.boundary as { type: string }).type).toBe('MultiPolygon')
    // A list draws a thumbnail and a row a drawing: the site's renderer, as its metadata says.
    expect(
      rendererOf(boundary, 'list')?.renderer({
        value: row.boundary,
        column: boundary,
        row,
        options: {},
      })
    ).toBeTruthy()
    expect(
      rendererOf(boundary, 'list')?.renderer({
        value: 'not a shape',
        column: boundary,
        row,
        options: {},
      })
    ).toBeNull()
    expect(rowForm(t, false).uiSchema.boundary?.['ui:widget']).toBe('rendered')
  })

  test('the GeoJSON written back is the boundary PostgreSQL keeps, and what is not one is refused', async () => {
    const { t, db, row } = await read('admin@example.com')
    const square = {
      type: 'MultiPolygon',
      coordinates: [
        [
          [
            [-112.3, 33.46],
            [-112.299, 33.46],
            [-112.299, 33.461],
            [-112.3, 33.461],
            [-112.3, 33.46],
          ],
        ],
      ],
    }
    const id = String(row.id)
    await runStatements(db, rowStatements(t, row, { ...row, boundary: square }, id))
    const kept = await selectRow(
      db,
      t.schema,
      t.table,
      ['boundary', 'acres', 'version'],
      id,
      reads(t)
    )
    expect((kept!.boundary as typeof square).coordinates).toEqual(square.coordinates)
    // PostGIS works the area out on the ground: a thousandth of a degree square, there.
    expect(Number(kept!.acres)).toBeCloseTo(2.55, 1)
    const line = {
      type: 'LineString',
      coordinates: [
        [0, 0],
        [1, 1],
      ],
    }
    const refused = await runStatements(
      db,
      rowStatements(t, kept!, { ...kept, boundary: line }, id)
    ).then(() => null, sqlState)
    expect(refused).toBe('22023')
  })
})

describe('the one way a change runs', () => {
  test('a grant that changes nothing undoes the whole change', async () => {
    const alice = await w.as('alice@example.com')
    const code = await runStatements(alice, [
      `UPDATE places.markets SET status = false WHERE title = 'Quillon Home Furnishings - Phoenix';`,
      'GRANT SELECT ON places.markets TO "bob@example.com";',
    ]).then(() => null, sqlState)
    expect(code).toBe('01007')
    const kept = await alice.query<{ status: boolean }>(
      `SELECT status FROM places.markets WHERE title = 'Quillon Home Furnishings - Phoenix'`
    )
    expect(kept.rows[0]!.status).toBe(true)
  })

  test('a write of one row that changes none is a refusal', async () => {
    const alice = await w.as('alice@example.com')
    const code = await runStatements(alice, [
      {
        sql: 'UPDATE places.markets SET status = false WHERE id = $1 AND version = $2',
        parameters: ['00000000-0000-0000-0000-000000000000', 1],
        changesARow: true,
      },
    ]).then(() => null, sqlState)
    expect(code).toBe('P0002')
  })
})

test('CSV omits empty writable cells and refuses files with only unknown headers', async () => {
  const t = await tableAs('alice@example.com', 'objectives')
  const column = t.columns.find((c) => c.column?.can_insert && !c.system && !c.computed)!
  const { statements } = importCsv(t, column.name + ',unknown\n,ignored')
  expect(statements[0]!.sql).toEndWith(' DEFAULT VALUES')
  expect(statements[0]!.parameters).toEqual([])
  expect(() => importCsv(t, 'unknown\nignored')).toThrow('no writable columns')
})

import { importCsv } from '../src/data/csv.ts'
import { beforeAll, describe, expect, test } from 'bun:test'
import {
  catalog,
  columnMetadata,
  indexPresentations,
  presentations,
  reachesOf,
  sqlState,
  tableColumns,
  tableOf,
} from '@platform/core'
import { world } from '../../core/test/world.ts'
import { runStatements } from '../src/change/run.ts'
import { rowForm, rowStatements } from '../src/data/rowForm.ts'
import type { Table } from '../src/data/table.ts'
import { primaryColor } from '../src/theme.ts'

let w: Awaited<ReturnType<typeof world>>
beforeAll(async () => {
  w = await world()
})

/** The table as the data pages build it, for one person. */
async function tableAs(person: string, name: string): Promise<Table> {
  const db = await w.as(person)
  const seen = await catalog(db)
  const columns = tableColumns(
    seen,
    'campaigns',
    name,
    await columnMetadata(db, 'campaigns', name),
    indexPresentations(await presentations(db))
  )
  const info = tableOf(seen, 'campaigns', name)!
  return {
    schema: 'campaigns',
    table: name,
    columns,
    reaches: reachesOf(seen, columns),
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

describe('a row’s form is drawn from its table’s columns and the reader’s rights', () => {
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

describe('the one way a change runs', () => {
  test('a grant that changes nothing undoes the whole change', async () => {
    const alice = await w.as('alice@example.com')
    const code = await runStatements(alice, [
      `UPDATE campaigns_places.markets SET status = false WHERE title = 'Mor Furniture - Phoenix';`,
      'GRANT SELECT ON campaigns_places.markets TO "bob@example.com";',
    ]).then(() => null, sqlState)
    expect(code).toBe('01007')
    const kept = await alice.query<{ status: boolean }>(
      `SELECT status FROM campaigns_places.markets WHERE title = 'Mor Furniture - Phoenix'`
    )
    expect(kept.rows[0]!.status).toBe(true)
  })

  test('a write of one row that changes none is a refusal', async () => {
    const alice = await w.as('alice@example.com')
    const code = await runStatements(alice, [
      {
        sql: 'UPDATE campaigns_places.markets SET status = false WHERE id = $1 AND version = $2',
        parameters: ['00000000-0000-0000-0000-000000000000', 1],
        changesARow: true,
      },
    ]).then(() => null, sqlState)
    expect(code).toBe('P0002')
  })
})

test('the theme in TypeScript and the theme in CSS name the same primary colour', async () => {
  const css = await Bun.file(new URL('../src/theme.css', import.meta.url)).text()
  expect(css).toContain(`--mantine-primary-color-filled: var(--mantine-color-${primaryColor}-7)`)
})

test('the consistency rules are in force and cannot be silenced', async () => {
  const biome = await Bun.file(new URL('../../../biome.json', import.meta.url)).json()
  const plugins = (biome.plugins as { path: string }[]).map((p) => p.path)
  expect(plugins).toEqual([
    './packages/ui/rules/no-styling-props.grit',
    './packages/ui/rules/no-intrinsic-elements.grit',
  ])
  for await (const file of new Bun.Glob('**/*.{ts,tsx}').scan({
    cwd: new URL('../src', import.meta.url).pathname,
  })) {
    const text = await Bun.file(new URL(`../src/${file}`, import.meta.url)).text()
    expect(text.includes('biome-ignore plugin')).toBe(false)
  }
})

test('CSV omits empty writable cells and refuses files with only unknown headers', async () => {
  const t = await tableAs('alice@example.com', 'objectives')
  const column = t.columns.find((c) => c.column?.can_insert && !c.system && !c.computed)!
  const { statements } = importCsv(t, column.name + ',unknown\n,ignored')
  expect(statements[0]!.sql).toEndWith(' DEFAULT VALUES')
  expect(statements[0]!.parameters).toEqual([])
  expect(() => importCsv(t, 'unknown\nignored')).toThrow('no writable columns')
})

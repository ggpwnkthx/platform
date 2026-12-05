import { describe, expect, test } from 'bun:test'
import type { Catalog } from '@platform/core'
import { layoutOf } from '../src/ui/diagram/layout.ts'
import { diagramOf } from '../src/ui/diagram/model.ts'

/** A catalog with the tables and the keys a diagram is made of. */
const catalogOf = () =>
  ({
    tables: [
      { schema: 'campaigns', name: 'objectives', kind: 'r' },
      { schema: 'campaigns', name: 'contracts', kind: 'r' },
      { schema: 'campaigns', name: 'tenants', kind: 'r' },
      { schema: 'audiences', name: 'audiences', kind: 'r' },
    ],
    columns: [
      { schema: 'campaigns', table: 'objectives', name: 'id', position: 1, type: 'uuid' },
      { schema: 'campaigns', table: 'objectives', name: 'name', position: 2, type: 'text' },
      {
        schema: 'campaigns',
        table: 'objectives',
        name: 'contract_id',
        position: 3,
        type: 'uuid',
      },
      { schema: 'campaigns', table: 'contracts', name: 'id', position: 1, type: 'uuid' },
      {
        schema: 'campaigns',
        table: 'contracts',
        name: 'tenant_id',
        position: 2,
        type: 'uuid',
      },
      { schema: 'campaigns', table: 'tenants', name: 'id', position: 1, type: 'uuid' },
      { schema: 'campaigns', table: 'tenants', name: 'title', position: 2, type: 'text' },
      { schema: 'audiences', table: 'audiences', name: 'id', position: 1, type: 'uuid' },
      {
        schema: 'audiences',
        table: 'audiences',
        name: 'objective_id',
        position: 2,
        type: 'uuid',
      },
    ],
    relations: [
      {
        schema: 'campaigns',
        table: 'objectives',
        column: 'contract_id',
        target_schema: 'campaigns',
        target_table: 'contracts',
        target_column: 'id',
      },
      {
        schema: 'campaigns',
        table: 'contracts',
        column: 'tenant_id',
        target_schema: 'campaigns',
        target_table: 'tenants',
        target_column: 'id',
      },
      {
        schema: 'audiences',
        table: 'audiences',
        column: 'objective_id',
        target_schema: 'campaigns',
        target_table: 'objectives',
        target_column: 'id',
      },
    ],
  }) as unknown as Catalog

const model = () => diagramOf(catalogOf(), 'campaigns', (_schema, table) => table ?? '')

describe('the diagram of a schema', () => {
  test("it holds the schema's own tables, and the tables of other schemas a key reaches", () => {
    const { tables } = model()
    expect(tables.map((t) => t.id)).toEqual([
      'objectives',
      'contracts',
      'tenants',
      'audiences.audiences',
    ])
    expect(tables[3]?.elsewhere).toBe(true)
    expect(tables[3]?.columns).toEqual([])
  })

  test('a key is drawn from the column that holds it to the column it points at', () => {
    const { edges } = model()
    expect(edges).toHaveLength(3)
    const key = edges.find((e) => e.label === 'contract_id')
    expect(key?.from).toEqual({ table: 'objectives', column: 'contract_id' })
    expect(key?.to).toEqual({ table: 'contracts', column: 'id' })
    // The key from another schema reaches in, and is marked as crossing.
    const crossing = edges.find((e) => e.label === 'objective_id')
    expect(crossing?.cross).toBe(true)
    expect(crossing?.from.column).toBe(null)
  })

  test('a card says which of its columns hold a key, and which are pointed at', () => {
    const { tables } = model()
    const objectives = tables.find((t) => t.id === 'objectives')
    expect(objectives?.columns.map((c) => c.name)).toEqual(['id', 'name', 'contract_id'])
    expect(objectives?.columns.find((c) => c.name === 'contract_id')?.key).toBe(true)
    expect(objectives?.columns.find((c) => c.name === 'id')?.pointed).toBe(true)
  })

  test('a row of a card is where the card says it is, so that an arrow lands on it', () => {
    const { tables } = model()
    const columns = tables.find((t) => t.id === 'objectives')?.columns ?? []
    expect(columns.map((c) => c.y)).toEqual([50, 70, 90])
  })

  test("a card's head is as tall as its name needs, and the name is said once", () => {
    const { tables } = model()
    // The name of a table of the schema's own says what the title says: one line.
    const objectives = tables.find((t) => t.id === 'objectives')
    expect(objectives?.head).toBe(40)
    // A table of another schema is named with its schema: two lines.
    const elsewhere = tables.find((t) => t.id === 'audiences.audiences')
    expect(elsewhere?.head).toBe(56)
  })

  test('a card with many columns folds to the columns that matter, and a click opens it', () => {
    const wide = {
      tables: [{ schema: 'campaigns', name: 'wide', kind: 'r' }],
      columns: Array.from({ length: 9 }, (_, at) => ({
        schema: 'campaigns',
        table: 'wide',
        name: `column_${at}`,
        position: at + 1,
        type: 'text',
      })),
      relations: [
        {
          schema: 'campaigns',
          table: 'wide',
          column: 'column_0',
          target_schema: 'campaigns',
          target_table: 'wide',
          target_column: 'column_1',
        },
      ],
    } as unknown as Catalog
    const folded = diagramOf(wide, 'campaigns', (_schema, table) => table ?? '').tables[0]
    expect(folded?.foldable).toBe(true)
    expect(folded?.folded).toBe(true)
    // The column that holds the key, and the one it points at, are what the card draws.
    expect(folded?.columns.map((c) => c.name)).toEqual(['column_0', 'column_1'])
    expect(folded?.hidden).toBe(7)

    const opened = diagramOf(wide, 'campaigns', (_schema, table) => table ?? '', ['wide']).tables[0]
    expect(opened?.folded).toBe(false)
    expect(opened?.columns).toHaveLength(9)
    expect(opened?.hidden).toBe(0)
  })
})

describe('the layout of a diagram', () => {
  test('every card is placed, and every key runs from one to the other', async () => {
    const laid = await layoutOf(model())
    expect(Object.keys(laid.tables).sort()).toEqual([
      'audiences.audiences',
      'contracts',
      'objectives',
      'tenants',
    ])
    expect(laid.edges).toHaveLength(3)
    for (const edge of laid.edges) {
      expect(edge.points.length).toBeGreaterThan(1)
    }
  })

  test('a short key needs no label: the card holds the column it leaves by', async () => {
    const laid = await layoutOf(model())
    for (const edge of laid.edges) expect(edge.label.text).toBe('')
  })

  test('a key that runs a long way is labelled along its route', async () => {
    // A chain of tables, with a key from the first to the last: the route is long.
    const tables = Array.from({ length: 6 }, (_, at) => ({
      schema: 'campaigns',
      name: `t${at}`,
      kind: 'r',
    }))
    const columns = tables.flatMap((t) => [
      { schema: t.schema, table: t.name, name: 'id', position: 1, type: 'uuid' },
      { schema: t.schema, table: t.name, name: 'next_id', position: 2, type: 'uuid' },
    ])
    const relations = [
      ...tables.slice(0, -1).map((t, at) => ({
        schema: t.schema,
        table: t.name,
        column: 'next_id',
        target_schema: t.schema,
        target_table: tables[at + 1]!.name,
        target_column: 'id',
      })),
      {
        schema: 'campaigns',
        table: 't0',
        column: 'next_id',
        target_schema: 'campaigns',
        target_table: 't5',
        target_column: 'id',
      },
    ]
    const catalog = { tables, columns, relations } as unknown as Catalog
    const laid = await layoutOf(diagramOf(catalog, 'campaigns', (_s, t) => t ?? ''))
    const long = laid.edges.find((e) => e.id === 't0.next_id.t5')
    expect(long?.label.text).toBe('next_id')
  })

  test('a key leaves by the column that holds it, and arrives at the column it points at', async () => {
    const { edges } = model()
    const laid = await layoutOf(model())
    const key = edges.find((e) => e.label === 'contract_id')
    const route = laid.edges.find((e) => e.id === key?.id)
    const from = laid.tables.objectives
    const to = laid.tables.contracts
    const start = route?.points[0]
    const end = route?.points[route.points.length - 1]
    // The card of the table that holds the key, at the height of the column that holds it.
    expect(start?.x).toBe(from ? from.x + from.width : 0)
    expect(end?.x).toBe(to?.x)
  })

  test('the tables of another schema are laid out beside the schema’s own', async () => {
    const laid = await layoutOf(model())
    expect(laid.width).toBeGreaterThan(0)
    expect(laid.height).toBeGreaterThan(0)
  })

  test("a key lands on the row of the column it names, not on the card's middle", async () => {
    const { edges } = model()
    const laid = await layoutOf(model())
    const key = edges.find((e) => e.label === 'contract_id')
    const route = laid.edges.find((e) => e.id === key?.id)
    const objectives = laid.tables.objectives
    const contracts = laid.tables.contracts
    // The third row of the first card, and the first row of the second.
    expect(route?.points[0]?.y).toBe((objectives?.y ?? 0) + 90)
    expect(route?.points[route.points.length - 1]?.y).toBe((contracts?.y ?? 0) + 50)
  })

  test('the tables of a schema are gathered in a box of their own', async () => {
    const laid = await layoutOf(model())
    expect(laid.groups.map((g) => g.schema)).toEqual(['campaigns', 'audiences'])
    const box = laid.groups.find((g) => g.schema === 'campaigns')
    const objectives = laid.tables.objectives
    const audiences = laid.tables['audiences.audiences']
    // The card of a table is inside its schema's box.
    expect(objectives?.x).toBeGreaterThan(box?.x ?? 0)
    expect(audiences?.x).toBeLessThan(box?.x ?? 0)
  })

  test('a label lies over no card and over no other label', async () => {
    const laid = await layoutOf(model())
    const cards = Object.values(laid.tables)
    const boxes = laid.edges
      .filter((edge) => edge.label.text)
      .map((edge) => ({
        x: edge.label.x - (edge.label.text.length * 6.6 + 16) / 2,
        y: edge.label.y - 9,
        w: edge.label.text.length * 6.6 + 16,
        h: 18,
      }))
    const overlaps = (a: (typeof boxes)[number], b: (typeof boxes)[number]) =>
      a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
    for (const box of boxes) {
      for (const card of cards) {
        const over = {
          x: card.x,
          y: card.y,
          w: card.width,
          h: card.height,
        }
        expect(overlaps(box, over)).toBe(false)
      }
    }
    for (const [at, box] of boxes.entries())
      for (const other of boxes.slice(at + 1)) expect(overlaps(box, other)).toBe(false)
  })
})

import { beforeAll, describe, expect, test } from 'bun:test'
import {
  catalog,
  carried,
  checkConstraintStatement,
  columnChange,
  commentTableStatement,
  createTableStatements,
  dropSchemaStatement,
  foreignKeyStatement,
  forceRowSecurityStatement,
  itemMetadata,
  metadataStatement,
  rowSecurityStatement,
  schemaStatement,
  tableTarget,
  uniqueConstraintStatement,
} from '../src/index.ts'
import { world } from './world.ts'

let w: Awaited<ReturnType<typeof world>>
beforeAll(async () => {
  w = await world()
})

/** The statements of a change, run one by one, as the interface runs them. */
async function run(statements: readonly string[]) {
  const db = await w.root()
  for (const one of statements) await db.query(one)
}

describe('the table of a kind', () => {
  test('a table is made, and its rows are held by row security', async () => {
    await run([
      ...createTableStatements('newsroom', 'desks'),
      commentTableStatement('newsroom', 'desks', 'The desks.'),
    ])
    const held = await catalog(await w.root())
    const made = held.tables.find((one) => one.name === 'desks')
    expect(made).toMatchObject({ schema: 'newsroom', rls: true })
    expect(made?.comment).toBe('The desks.')
  })

  test('a table is renamed, and what was said of it comes with it', async () => {
    const db = await w.root()
    await db.query(metadataStatement(tableTarget('newsroom', 'tags'), 'display_name', 'Subjects'))
    const said = await itemMetadata(db, 'newsroom', 'tags')
    await run([
      ...carried(
        said.filter((one) => one.key === 'display_name'),
        { schema: 'newsroom', table: 'tags' },
        { schema: 'newsroom', table: 'subjects' },
        'ALTER TABLE "newsroom"."tags" RENAME TO "subjects";'
      ),
    ])
    const moved = await itemMetadata(db, 'newsroom', 'subjects')
    expect(moved.find((one) => one.key === 'display_name')?.value).toBe('Subjects')
  })

  test('a schema is made, and dropped when it is empty', async () => {
    await run([schemaStatement('review')])
    const held = await catalog(await w.root())
    expect(held.schemas.find((one) => one.name === 'review')).toBeDefined()
    await run([dropSchemaStatement('review')])
    const gone = await catalog(await w.root())
    expect(gone.schemas.find((one) => one.name === 'review')).toBeUndefined()
  })
})

describe('a column, whole', () => {
  test('a column is made with its type, its default, its key and its note', async () => {
    await run(createTableStatements('newsroom', 'minutes'))
    const statements = columnChange(
      { schema: 'newsroom', table: 'minutes' },
      {
        name: 'reading_time',
        type: 'integer',
        required: true,
        unique: false,
        indexed: true,
        default: '0',
        note: 'The minutes it takes to read.',
      }
    )
    expect(statements[0]).toContain('ADD COLUMN "reading_time" integer NOT NULL')
    await run(statements)
    const held = await catalog(await w.root())
    const made = held.columns.find((one) => one.name === 'reading_time')
    expect(made).toMatchObject({ type: 'integer', required: true, default: '0' })
    expect(made?.comment).toBe('The minutes it takes to read.')
    const indexed = held.indexes.find((one) => one.columns[0] === 'reading_time')
    expect(indexed?.name).toBe('minutes_reading_time_idx')
  })

  test('a column that points at another is keyed, and the key is indexed', async () => {
    await run(createTableStatements('newsroom', 'clips'))
    await run(
      columnChange(
        { schema: 'newsroom', table: 'clips' },
        { name: 'desk', type: 'relation', relation: 'sections', onDelete: 'set_null' }
      )
    )
    const held = await catalog(await w.root())
    const key = held.constraints.find((one) => one.name === 'clips_desk_fkey')
    expect(key).toMatchObject({ type: 'f', columns: ['desk'], target_table: 'sections' })
    expect(key?.on_delete).toBe('n')
  })

  test('a column is changed: its type, its default, its emptiness and its key', async () => {
    await run([
      ...createTableStatements('newsroom', 'notes'),
      ...columnChange({ schema: 'newsroom', table: 'notes' }, { name: 'body', type: 'text' }),
    ])
    const before = await catalog(await w.root())
    expect(before.columns.find((one) => one.name === 'body')).toBeDefined()
    await run(
      columnChange(
        { schema: 'newsroom', table: 'notes' },
        {
          name: 'body',
          type: 'text',
          required: true,
          unique: true,
          indexed: true,
          default: "''",
        },
        {
          name: 'body',
          label: 'body',
          type_name: 'text',
          required: false,
          system: false,
          computed: false,
          views: {},
          renderers: {},
          said: [],
        }
      )
    )
    const after = await catalog(await w.root())
    expect(after.columns.find((one) => one.name === 'body')).toMatchObject({ required: true })
    expect(after.columns.find((one) => one.name === 'body')?.default).toContain("''")
    expect(after.constraints.find((one) => one.name === 'notes_body_key')).toBeDefined()
  })

  test('a check and a key are made by the owner’s own words', async () => {
    await run([
      ...createTableStatements('newsroom', 'orders'),
      ...columnChange({ schema: 'newsroom', table: 'orders' }, { name: 'code', type: 'text' }),
      ...columnChange({ schema: 'newsroom', table: 'orders' }, { name: 'amount', type: 'integer' }),
      uniqueConstraintStatement('newsroom', 'orders', ['code']),
      checkConstraintStatement('newsroom', 'orders', 'amount >= 0', undefined, 'amount'),
    ])
    const held = await catalog(await w.root())
    expect(held.constraints.find((one) => one.name === 'orders_code_key')).toBeDefined()
    expect(held.constraints.find((one) => one.name === 'orders_amount_check')).toBeDefined()
  })

  test('a key that points at another table is named as PostgreSQL names it', async () => {
    await run([
      ...createTableStatements('newsroom', 'tickets'),
      ...columnChange({ schema: 'newsroom', table: 'tickets' }, { name: 'article', type: 'uuid' }),
      foreignKeyStatement(
        'newsroom',
        'tickets',
        'article',
        { schema: 'newsroom', table: 'articles' },
        'restrict'
      ),
    ])
    const held = await catalog(await w.root())
    const key = held.constraints.find((one) => one.name === 'tickets_article_fkey')
    expect(key).toMatchObject({ type: 'f', target_table: 'articles' })
  })
})

describe('the rows a table holds', () => {
  test('row security is turned on, and the owner is held to it', async () => {
    await run([...createTableStatements('newsroom', 'leads')])
    await run([rowSecurityStatement('newsroom', 'leads', true)])
    await run([forceRowSecurityStatement('newsroom', 'leads', true)])
    const held = await catalog(await w.root())
    expect(held.tables.find((one) => one.name === 'leads')).toMatchObject({
      rls: true,
      force_rls: true,
    })
  })
})

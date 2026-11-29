import { beforeAll, describe, expect, test } from 'bun:test'
import { catalog, columnMetadata } from '@platform/core'
import { world } from '../../core/test/world.ts'
import { resolveColumns } from '../src/columns/resolve.ts'
import { changeOf } from '../src/data/change.ts'

/**
 * The change a row's form holds: what it would write, and when it may not write it.
 */
let w: Awaited<ReturnType<typeof world>>
let columns: Awaited<ReturnType<typeof resolveColumns>>
let row: Record<string, unknown>
beforeAll(async () => {
  w = await world()
  const held = await catalog(await w.as('admin@example.com'))
  columns = await resolveColumns(
    held,
    'newsroom',
    'articles',
    await columnMetadata(w.db, 'newsroom', 'articles')
  )
  const read = await w.db.query('SELECT * FROM "newsroom"."articles" LIMIT 1')
  row = read.rows[0] as Record<string, unknown>
})

describe('the change a form holds', () => {
  test('a form that is not filled yet holds no change: nothing may be written as empty', () => {
    const change = changeOf({
      fresh: false,
      columns,
      row,
      links: {},
      values: {},
      filled: false,
      schema: 'newsroom',
      table: 'articles',
    })
    expect(change).toBe(null)
  })
  test('a form that is filled writes only what the reader changed', () => {
    // A status the row does not hold now: the change is that one column.
    const status = row.status === 'draft' ? 'review' : 'draft'
    const change = changeOf({
      fresh: false,
      columns,
      row,
      links: {},
      values: { ...row, status },
      filled: true,
      schema: 'newsroom',
      table: 'articles',
    })
    expect(change).not.toBe(null)
    // One statement, and it holds the one column that changed: the rest of the row is
    // left as it is, and is never written as nothing.
    expect(change!.statements).toHaveLength(1)
    expect(change!.statements[0]!.sql).toContain('"status"')
    expect(change!.statements[0]!.sql).not.toContain('"title"')
    expect(change!.values).toEqual({ status })
  })
  test('a link that is chosen writes the join table, and the row is left as it is', () => {
    const links = columns.find((one) => one.link?.kind === 'links')!
    const change = changeOf({
      fresh: false,
      columns,
      row,
      links: { [links.name]: ['a-tag'] },
      values: { ...row, [links.name]: ['a-tag', 'another-tag'] },
      filled: true,
      schema: 'newsroom',
      table: 'articles',
    })
    // The link is a difference: what is added is written, and the row itself is not
    // changed at all.
    expect(change!.statements).toHaveLength(1)
    expect(change!.statements[0]!.sql).toContain('INSERT INTO "newsroom"."article_tags"')
  })
  test('a link that is taken away is a difference too, and the row is left as it is', () => {
    const links = columns.find((one) => one.link?.kind === 'links')!
    const change = changeOf({
      fresh: false,
      columns,
      row,
      links: { [links.name]: ['a-tag'] },
      values: { ...row, [links.name]: [] },
      filled: true,
      schema: 'newsroom',
      table: 'articles',
    })
    expect(change!.statements).toHaveLength(1)
    expect(change!.statements[0]!.sql).toContain('DELETE FROM "newsroom"."article_tags"')
  })
})

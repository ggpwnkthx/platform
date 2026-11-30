import { beforeAll, describe, expect, test } from 'bun:test'
import { allOf, readGroups, selectRows } from '../src/index.ts'
import { world } from './world.ts'

let w: Awaited<ReturnType<typeof world>>
beforeAll(async () => {
  w = await world()
})

describe('the groups of a table', () => {
  test('PostgreSQL counts the groups, and the count is of the whole group', async () => {
    const db = await w.as('admin@example.com')
    const groups = await readGroups(db, {
      schema: 'newsroom',
      table: 'articles',
      column: 'status',
    })
    expect(groups.map((one) => one.key)).toEqual(['draft', 'published', 'review'])
    expect(groups.find((one) => one.key === 'published')?.count).toBe(36)
  })

  test('a group is counted under the reader own rights', async () => {
    const db = await w.as('alice@example.com')
    const groups = await readGroups(db, {
      schema: 'newsroom',
      table: 'articles',
      column: 'status',
    })
    // Alice reads every published article, and the ones she wrote herself.
    expect(groups.find((one) => one.key === 'published')?.count).toBe(36)
    expect(groups.find((one) => one.key === 'draft')?.count).toBe(6)
    expect(groups.find((one) => one.key === 'review')?.count).toBe(6)
  })

  test('the groups are counted under the filter of the reader', async () => {
    const db = await w.as('admin@example.com')
    const groups = await readGroups(db, {
      schema: 'newsroom',
      table: 'articles',
      column: 'status',
      filter: allOf({ column: 'status', op: 'eq', value: 'published' }),
    })
    expect(groups).toEqual([{ key: 'published', count: 36 }])
  })

  test('a row with nothing in the grouped column is in no group', async () => {
    const db = await w.as('admin@example.com')
    const groups = await readGroups(db, {
      schema: 'newsroom',
      table: 'sections',
      column: 'desk_email',
    })
    // The Weather desk has no address, and is a group of no rows.
    expect(groups.map((one) => one.key)).not.toContain('')
    expect(groups.every((one) => one.key !== '')).toBe(true)
    expect(groups.find((one) => one.key === 'politics@example.com')?.count).toBe(1)
  })

  test('an opened group reads its own rows, and no other', async () => {
    const db = await w.as('admin@example.com')
    const group = { column: 'status', key: 'review' }
    const rows = await selectRows(db, {
      schema: 'newsroom',
      table: 'articles',
      columns: ['id', 'status'],
      group,
      limit: 50,
    })
    expect(rows.total).toBe(12)
    expect(rows.rows.every((one) => one.status === 'review')).toBe(true)
  })

  test('a page of a group is a page of it, and the count is of the whole group', async () => {
    const db = await w.as('admin@example.com')
    const group = { column: 'status', key: 'published' }
    const page = await selectRows(db, {
      schema: 'newsroom',
      table: 'articles',
      columns: ['id', 'status'],
      group,
      limit: 5,
      offset: 0,
    })
    expect(page.rows).toHaveLength(5)
    expect(page.total).toBe(36)
    const next = await selectRows(db, {
      schema: 'newsroom',
      table: 'articles',
      columns: ['id'],
      group,
      limit: 5,
      offset: 5,
    })
    expect(next.rows).toHaveLength(5)
    expect(next.rows[0]?.id).not.toBe(page.rows[0]?.id)
  })
})

import { beforeAll, describe, expect, test } from 'bun:test'
import { allOf, selectRows, type Filter, type RelationPath } from '../src/index.ts'
import { world } from './world.ts'

let w: Awaited<ReturnType<typeof world>>
beforeAll(async () => {
  w = await world()
})

/** The way an article reaches its tags: through the join table that links them. */
const path = (): RelationPath => ({
  kind: 'rows',
  schema: 'newsroom',
  table: 'article_tags',
  fk: 'article',
  target: 'tag',
  target_schema: 'newsroom',
  target_table: 'tags',
})

describe('the names on the other side', () => {
  test('the search finds a row by the name of the row it points at', async () => {
    const db = await w.as('alice@example.com')
    const bySection = await selectRows(db, {
      schema: 'newsroom',
      table: 'articles',
      columns: ['id', 'title'],
      search: 'Sport',
      searchable: ['title'],
      reaches: {
        section: {
          kind: 'column',
          schema: 'newsroom',
          table: 'sections',
          column: 'section',
          target_column: 'id',
          label: 'name',
        },
      },
      limit: 50,
    })
    expect(bySection.total).toBeGreaterThan(0)
    // The search of the columns alone finds nothing: the name is on the other side.
    const byTitle = await selectRows(db, {
      schema: 'newsroom',
      table: 'articles',
      columns: ['id'],
      search: 'Sport',
      searchable: ['title'],
      limit: 50,
    })
    expect(byTitle.total).toBe(0)
  })

  test('the search follows the links of a join table', async () => {
    const db = await w.as('alice@example.com')
    const found = await selectRows(db, {
      schema: 'newsroom',
      table: 'articles',
      columns: ['id'],
      search: 'Sport',
      searchable: ['title'],
      reaches: { tags: { ...path(), label: 'name' } },
      limit: 50,
    })
    expect(found.total).toBeGreaterThan(0)
  })

  test('the search follows the rows that point at a row', async () => {
    const db = await w.as('alice@example.com')
    // The corrections are the rows that point at an article, and the table they live in
    // is also the table of the rows themselves: it may not be joined to itself.
    const found = await selectRows(db, {
      schema: 'newsroom',
      table: 'articles',
      columns: ['id'],
      search: 'misattributed',
      searchable: ['title'],
      reaches: {
        corrections: {
          kind: 'rows',
          schema: 'newsroom',
          table: 'corrections',
          fk: 'article',
          target: 'id',
          target_schema: 'newsroom',
          target_table: 'corrections',
          label: 'wording',
        },
      },
      limit: 50,
    })
    expect(found.total).toBeGreaterThan(0)
  })
})

describe('the groups of a filter', () => {
  const rowsOf = async (filter: Filter) => {
    const db = await w.as('alice@example.com')
    const found = await selectRows(db, {
      schema: 'newsroom',
      table: 'articles',
      columns: ['id', 'status', 'word_count'],
      filter,
      limit: 100,
    })
    return found.rows
  }

  test('a group of "all" asks every condition of it', async () => {
    // Two conditions on one column that cannot both be true: no row is of them.
    const rows = await rowsOf(
      allOf(
        { column: 'status', op: 'eq', value: 'published' },
        { column: 'status', op: 'neq', value: 'published' }
      )
    )
    expect(rows).toHaveLength(0)
  })

  test('a group of "any" asks one condition of it', async () => {
    const published = await rowsOf(allOf({ column: 'status', op: 'eq', value: 'published' }))
    const draft = await rowsOf(allOf({ column: 'status', op: 'eq', value: 'draft' }))
    const either = await rowsOf({
      groups: [
        {
          any: true,
          conditions: [
            { column: 'status', op: 'eq', value: 'published' },
            { column: 'status', op: 'eq', value: 'draft' },
          ],
        },
      ],
    })
    expect(either).toHaveLength(published.length + draft.length)
    expect(either.every((one) => ['published', 'draft'].includes(String(one.status)))).toBe(true)
  })

  test('two groups are asked together: every group of them', async () => {
    const published = await rowsOf(allOf({ column: 'status', op: 'eq', value: 'published' }))
    const both = await rowsOf({
      groups: [
        { any: false, conditions: [{ column: 'status', op: 'eq', value: 'published' }] },
        { any: false, conditions: [{ column: 'word_count', op: 'gte', value: 2000 }] },
      ],
    })
    expect(both.length).toBeLessThan(published.length)
    expect(both.every((one) => Number(one.word_count) >= 2000)).toBe(true)
  })
})

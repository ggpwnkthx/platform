import { beforeAll, describe, expect, test } from 'bun:test'
import { allOf, catalog, pointingRows, selectRows } from '../src/index.ts'
import { world } from './world.ts'

let w: Awaited<ReturnType<typeof world>>
beforeAll(async () => {
  w = await world()
})

describe('the rows that point at a row', () => {
  test('a section says which articles are filed under it', async () => {
    const db = await w.as('alice@example.com')
    const cat = await catalog(db)
    const sections = await selectRows(db, {
      schema: 'newsroom',
      table: 'sections',
      columns: ['id', 'name'],
      limit: 8,
    })
    expect(sections.rows.length).toBeGreaterThan(0)
    let found = 0
    for (const section of sections.rows) {
      const pointing = await pointingRows(db, cat, 'newsroom', 'sections', String(section.id))
      const articles = pointing.find((one) => one.table === 'articles')
      expect(articles).toBeDefined()
      if (articles?.rows.length) {
        found += articles.rows.length
        // The rows are known by their own name, not by their id.
        expect(articles.rows[0]!.label).not.toBe(articles.rows[0]!.id)
        expect(articles.rows[0]!.label.length).toBeGreaterThan(0)
      }
    }
    expect(found).toBeGreaterThan(0)
  })

  test('an article says which corrections point at it', async () => {
    const db = await w.as('alice@example.com')
    const cat = await catalog(db)
    const articles = await selectRows(db, {
      schema: 'newsroom',
      table: 'articles',
      columns: ['id', 'title'],
      filter: allOf({ column: 'status', op: 'eq', value: 'published' }),
      limit: 20,
    })
    let found = 0
    for (const article of articles.rows) {
      const pointing = await pointingRows(db, cat, 'newsroom', 'articles', String(article.id))
      const corrections = pointing.find((one) => one.table === 'corrections')
      if (corrections?.rows.length) found += corrections.rows.length
    }
    expect(found).toBeGreaterThan(0)
  })

  test('a row nothing points at says so, and not what it may not read', async () => {
    const db = await w.as('alice@example.com')
    const cat = await catalog(db)
    const sections = await selectRows(db, {
      schema: 'newsroom',
      table: 'sections',
      columns: ['id'],
      limit: 1,
    })
    const section = sections.rows[0]!
    const pointing = await pointingRows(db, cat, 'newsroom', 'sections', String(section.id))
    // Every relation that points at the section is named, with the rows that stand on it.
    expect(pointing.map((one) => one.table)).toContain('articles')
    // A table with no relation pointing at it has nothing to say.
    const alone = await pointingRows(
      db,
      cat,
      'newsroom',
      'tags',
      '00000000-0000-0000-0000-000000000000'
    )
    expect(alone).toEqual([])
  })
})

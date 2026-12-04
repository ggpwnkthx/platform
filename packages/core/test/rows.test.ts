/**
 * The rows a table is read with, as the statements they become: a column is one name, whatever
 * it is called. A name with a dot in it is made by nothing the platform makes (see the kit's
 * `objectName`), but one made by hand, or by a statement of another day, is still read as the
 * one name it is — never as the column of another table.
 */
import { describe, expect, test } from 'bun:test'
import type { Db, Result } from '../src/db.ts'
import { selectRows } from '../src/rows.ts'

/** A database that answers nothing, and keeps the statements it was given. */
function recorder(): Db & { said: string[] } {
  const said: string[] = []
  const answer = async (text: string): Promise<Result> => {
    said.push(text)
    return { rows: [], fields: [], command: 'SELECT', rowCount: 0 }
  }
  return { said, query: answer } as unknown as Db & { said: string[] }
}

describe('a column the platform reads', () => {
  test('is one name, though it has a dot in it', async () => {
    const db = recorder()
    await selectRows(db, {
      schema: 'newsroom',
      table: 'articles',
      columns: ['title', 'a.b'],
      sort: ['a.b'],
      limit: 10,
    })
    const [read] = db.said
    expect(read).toContain('"a.b"')
    expect(read).toContain('order by "a.b"')
    // Never the column `b` of the table `a`.
    expect(read).not.toContain('"a"."b"')
  })

  test('is one name in a filter, and in the search of it', async () => {
    const db = recorder()
    await selectRows(db, {
      schema: 'newsroom',
      table: 'articles',
      columns: ['a.b'],
      filter: { groups: [{ any: false, conditions: [{ column: 'a.b', op: 'eq', value: 'x' }] }] },
      search: 'x',
      searchable: ['a.b'],
      limit: 10,
    })
    for (const said of db.said) {
      expect(said).toContain('"a.b" is not distinct from')
      expect(said).toContain('cast("a.b" as text)')
      expect(said).not.toContain('"a"."b"')
    }
  })

  test('is one name where it is read as another type', async () => {
    const db = recorder()
    await selectRows(db, {
      schema: 'newsroom',
      table: 'articles',
      columns: ['a.b'],
      read: { 'a.b': 'jsonb' },
      limit: 10,
    })
    expect(db.said[0]).toContain('cast("a.b" as "jsonb") as "a.b"')
  })
})

describe('a table the platform reads', () => {
  test('is one name, though it has a dot in it', async () => {
    const db = recorder()
    await selectRows(db, { schema: 'news.room', table: 'a.b', columns: ['title'], limit: 10 })
    expect(db.said[0]).toContain('from "news.room"."a.b"')
    // Never the table `b` of the schema `a`.
    expect(db.said[0]).not.toContain('"a"."b"')
  })

  test('is one name where a relation reaches it, and where its rows are counted', async () => {
    const db = recorder()
    const reaches = {
      tags: {
        kind: 'rows',
        schema: 'news.room',
        table: 'link.x',
        fk: 'ar.ticle',
        target: 'ta.g',
        target_schema: 'news.room',
        target_table: 'tags',
        label: 'na.me',
      },
    } as const
    await selectRows(db, {
      schema: 'news.room',
      table: 'a.b',
      columns: ['title'],
      reaches,
      filter: {
        groups: [{ any: false, conditions: [{ column: 'tags', op: 'has_any', value: 'x' }] }],
      },
      search: 'x',
      searchable: ['title'],
      limit: 10,
    })
    for (const said of db.said) {
      // The table of links, and the table it points at, are each read as the one name.
      expect(said).toContain('"news.room"."link.x" as "rel"')
      expect(said).toContain('"news.room"."tags" as "t"')
      // And so is every column of them, and of the table being read.
      expect(said).toContain('"rel"."ar.ticle"')
      expect(said).toContain('"rel"."ta.g"')
      expect(said).toContain('"t"."na.me"')
      expect(said).toContain('"news.room"."a.b"."id"')
      expect(said).not.toContain('"link"."x"')
      expect(said).not.toContain('"a"."b"')
    }
  })

  test('is one name where a column of it points at one row', async () => {
    const db = recorder()
    await selectRows(db, {
      schema: 'newsroom',
      table: 'articles',
      columns: ['title'],
      reaches: {
        section: {
          kind: 'column',
          schema: 'newsroom',
          table: 'sections',
          column: 'sec.tion',
          target_column: 'id',
          label: 'na.me',
        },
      },
      filter: {
        groups: [{ any: false, conditions: [{ column: 'section', op: 'has_none', value: 'x' }] }],
      },
      search: 'x',
      searchable: ['title'],
      limit: 10,
    })
    for (const said of db.said) {
      expect(said).toContain('"newsroom"."articles"."sec.tion"')
      expect(said).toContain('"rel"."na.me"')
      expect(said).not.toContain('"sec"."tion"')
    }
  })
})

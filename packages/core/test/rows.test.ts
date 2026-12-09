/**
 * The rows a table is read with, as the statements they become: a column is one name, whatever
 * it is called. A name with a dot in it is made by nothing the platform makes (see the kit's
 * `objectName`), but one made by hand, or by a statement of another day, is still read as the
 * one name it is — never as the column of another table.
 */
import { describe, expect, test } from 'bun:test'
import type { Db, Result } from '../src/db.ts'
import { selectRows } from '../src/rows.ts'
import type { Condition } from '../src/rows/query.ts'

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

  test('is one name where a condition asks of the rows a relation reaches', async () => {
    const db = recorder()
    await selectRows(db, {
      schema: 'news.room',
      table: 'a.b',
      columns: ['title'],
      reaches: {
        tags: {
          kind: 'rows',
          schema: 'news.room',
          table: 'link.x',
          fk: 'ar.ticle',
          target: 'ta.g',
          target_schema: 'news.room',
          target_table: 'ta.gs',
        },
      },
      filter: {
        groups: [
          {
            any: false,
            conditions: [
              {
                column: 'tags',
                op: 'has_any',
                value: null,
                where: { column: 'na.me', op: 'contains', value: 'x' },
              },
              // Every row it reaches answers it: the condition is held in parentheses, so
              // that the `is not true` is not read as part of the `is not distinct from`.
              {
                column: 'tags',
                op: 'has_all',
                value: null,
                where: { column: 'na.me', op: 'eq', value: 'x' },
              },
            ],
          },
        ],
      },
      limit: 10,
    })
    for (const said of db.said) {
      // The rows the relation reaches are read under an alias of their own, and the
      // condition is asked of that alias.
      expect(said).toContain('"news.room"."ta.gs" as "t"')
      expect(said).toContain('"rel"."ta.g"')
      expect(said).toContain('cast("t"."na.me" as text)')
      expect(said).toMatch(/\("t"\."na\.me" is not distinct from \$\d+\) is not true/)
      expect(said).not.toContain('"ta"."gs"')
      expect(said).not.toContain('"na"."me"')
    }
  })

  test('is read under a name of its own each time a condition reaches it', async () => {
    const db = recorder()
    // A section points at its parent, a section: the same table, reached again and again.
    const parent = {
      kind: 'column',
      schema: 'newsroom',
      table: 'sections',
      column: 'parent_id',
      target_column: 'id',
    } as const
    const round = (times: number): Condition =>
      times
        ? { column: 'parent_id', op: 'has_any', value: null, where: round(times - 1) }
        : { column: 'name', op: 'eq', value: 'x' }
    const asked = (times: number, further = true) =>
      selectRows(db, {
        schema: 'newsroom',
        table: 'sections',
        columns: ['name'],
        reaches: { parent_id: parent },
        further: further ? () => ({ parent_id: parent }) : undefined,
        filter: { groups: [{ any: false, conditions: [round(times)] }] },
        limit: 10,
        count: false,
      })
    await asked(3)
    const [said] = db.said
    // Each is found by the one before it, and the last is the one that is asked.
    expect(said).toContain('"newsroom"."sections" as "t"')
    expect(said).toContain('"t"."id" = "newsroom"."sections"."parent_id"')
    expect(said).toContain('"newsroom"."sections" as "t2"')
    expect(said).toContain('"t2"."id" = "t"."parent_id"')
    expect(said).toContain('"newsroom"."sections" as "t3"')
    expect(said).toContain('"t3"."id" = "t2"."parent_id"')
    expect(said).toContain('"t3"."name" is not distinct from')
    // A ring has no end of its own: the fourth relation is refused, whoever wrote it.
    await expect(asked(4)).rejects.toThrow('A filter follows 3 relations and no further')
    // And a table whose relations are not known is followed once: the second answers nothing.
    await asked(2, false)
    expect(db.said[1]).not.toContain('"t2"')
  })

  test('is one name where a condition asks of the row a column points at', async () => {
    const db = recorder()
    await selectRows(db, {
      schema: 'newsroom',
      table: 'articles',
      columns: ['title'],
      reaches: {
        section: {
          kind: 'column',
          schema: 'newsroom',
          table: 'sec.tions',
          column: 'sec.tion',
          target_column: 'id',
        },
      },
      filter: {
        groups: [
          {
            any: false,
            conditions: [
              {
                column: 'section',
                op: 'has_none',
                value: null,
                where: { column: 'na.me', op: 'eq', value: 'x' },
              },
            ],
          },
        ],
      },
      limit: 10,
    })
    for (const said of db.said) {
      expect(said).toContain('"newsroom"."sec.tions" as "t"')
      expect(said).toContain('"newsroom"."articles"."sec.tion"')
      expect(said).toContain('"t"."na.me" is not distinct from')
      expect(said).not.toContain('"sec"."tions"')
      expect(said).not.toContain('"na"."me"')
    }
  })
})

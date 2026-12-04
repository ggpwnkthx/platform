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

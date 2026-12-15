/**
 * What a widget adds up, as the statement it becomes: a column is one name, whatever it is
 * called; a group is named by the text of its column; and the answer is read as far as it is
 * asked for, and no further.
 */
import { describe, expect, test } from 'bun:test'
import type { Db, Result } from '../src/db.ts'
import { type Metric, metricName, readAggregate } from '../src/rows/aggregate.ts'

/** A database that answers nothing, and keeps the statements it was given. */
function recorder(): Db & { said: string[]; given: unknown[][] } {
  const said: string[] = []
  const given: unknown[][] = []
  const answer = async (text: string, params: unknown[] = []): Promise<Result> => {
    said.push(text)
    given.push(params)
    return { rows: [], fields: [], command: 'SELECT', rowCount: 0 }
  }
  return { said, given, query: answer } as unknown as Db & { said: string[]; given: unknown[][] }
}

describe('an aggregate read', () => {
  test('groups by the text of a column, and adds up what it is asked to', async () => {
    const db = recorder()
    await readAggregate(db, {
      schema: 'newsroom',
      table: 'articles',
      category: 'section',
      metrics: [
        { column: 'words', aggregate: 'sum' },
        { column: 'words', aggregate: 'avg' },
        { column: 'written_at', aggregate: 'min' },
        { column: 'written_at', aggregate: 'max' },
        { aggregate: 'count' },
      ],
      sort: ['category'],
    })
    const [read] = db.said
    expect(read).toContain('cast("section" as text) as "category"')
    expect(read).toContain('sum("words") as "sum_words"')
    expect(read).toContain('avg("words") as "avg_words"')
    expect(read).toContain('min("written_at") as "min_written_at"')
    expect(read).toContain('max("written_at") as "max_written_at"')
    expect(read).toContain('count(*)::int as "count"')
    expect(read).toContain('group by cast("section" as text)')
    expect(read).toContain('order by "category"')
    // One row further than is asked for, to know that there are more.
    expect(read).toContain('limit')
    expect(db.given[0]).toContain(501)
  })

  test('names a column as one name, though it has a dot in it', async () => {
    const db = recorder()
    await readAggregate(db, {
      schema: 'newsroom',
      table: 'articles',
      category: 'a.b',
      metrics: [{ column: 'c.d', aggregate: 'sum' }],
      filter: { groups: [{ any: false, conditions: [{ column: 'a.b', op: 'eq', value: 'x' }] }] },
    })
    const [read] = db.said
    expect(read).toContain('cast("a.b" as text)')
    expect(read).toContain('sum("c.d")')
    expect(read).toContain('"a.b" is not distinct from')
    // Never the column `b` of the table `a`.
    expect(read).not.toContain('"a"."b"')
  })

  test('splits each category into series, and orders by the name of a metric', async () => {
    const db = recorder()
    await readAggregate(db, {
      schema: 'newsroom',
      table: 'articles',
      category: 'section',
      series: 'writer',
      metrics: [{ column: 'words', aggregate: 'sum' }],
      sort: ['-sum_words', 'category'],
    })
    const [read] = db.said
    expect(read).toContain('cast("writer" as text) as "series"')
    expect(read).toContain('group by cast("section" as text), cast("writer" as text)')
    expect(read).toContain('order by "sum_words" desc')
    expect(read).toContain('"category" asc')
  })

  test('leaves out the rows whose key is empty, as a group with no key is no group', async () => {
    const db = recorder()
    await readAggregate(db, {
      schema: 'newsroom',
      table: 'articles',
      category: 'section',
      series: 'writer',
      metrics: [{ aggregate: 'count' }],
    })
    const [read] = db.said
    expect(read).toContain('cast("section" as text) is not null')
    expect(read).toContain('cast("writer" as text) is not null')
  })

  test('asks for one number where nothing is grouped', async () => {
    const db = recorder()
    const { groups, more } = await readAggregate(db, {
      schema: 'newsroom',
      table: 'articles',
      metrics: [{ aggregate: 'count' }],
    })
    const [read] = db.said
    expect(read).not.toContain('group by')
    expect(read).not.toContain('"category"')
    expect(db.given[0]).toContain(501)
    expect(groups).toEqual([])
    expect(more).toBe(false)
  })

  test('is refused where it adds up nothing, or a metric is of no column', async () => {
    const db = recorder()
    const asked = { schema: 'newsroom', table: 'articles' }
    await expect(readAggregate(db, { ...asked, metrics: [] })).rejects.toThrow('at least one thing')
    await expect(readAggregate(db, { ...asked, metrics: [{ aggregate: 'sum' }] })).rejects.toThrow(
      'A sum is of a column.'
    )
    const twice: Metric[] = [
      { column: 'words', aggregate: 'sum' },
      { column: 'words', aggregate: 'sum' },
    ]
    await expect(readAggregate(db, { ...asked, metrics: twice })).rejects.toThrow('under one name')
    expect(db.said).toEqual([])
  })
})

describe('the name a metric is answered under', () => {
  test('is the count, or the aggregate and its column', () => {
    expect(metricName({ aggregate: 'count' })).toBe('count')
    expect(metricName({ column: 'words', aggregate: 'sum' })).toBe('sum_words')
    expect(metricName({ column: 'words', aggregate: 'avg' })).toBe('avg_words')
  })
})

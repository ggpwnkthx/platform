/**
 * What a widget adds up, as the statement it becomes: a column is one name, whatever it is
 * called; a group is named by the text of its column; and the answer is read as far as it is
 * asked for, and no further.
 */
import { describe, expect, test } from 'bun:test'
import type { Db, Result } from '../src/db.ts'
import {
  type Metric,
  metricName,
  readAggregate,
  readChange,
  readHistogram,
} from '../src/rows/aggregate.ts'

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

describe('a grouping by period', () => {
  const asked = { schema: 'newsroom', table: 'articles' }

  test('names each group by the period its moment falls in', async () => {
    const db = recorder()
    await readAggregate(db, {
      ...asked,
      category: { column: 'written_at', period: 'month' },
      metrics: [{ aggregate: 'count' }],
      sort: ['-category'],
    })
    const [read] = db.said
    expect(read).toContain(
      `cast(date_trunc('month', "written_at"::timestamp) as text) as "category"`
    )
    expect(read).toContain(`group by cast(date_trunc('month', "written_at"::timestamp) as text)`)
    expect(read).toContain('order by "category" desc')
  })

  test('is the text of the column, where no period is asked for', async () => {
    const db = recorder()
    await readAggregate(db, {
      ...asked,
      category: { column: 'written_at' },
      metrics: [{ aggregate: 'count' }],
    })
    expect(db.said[0]).toContain('cast("written_at" as text) as "category"')
  })

  test('is refused where the period is not one', async () => {
    const db = recorder()
    await expect(
      readAggregate(db, {
        ...asked,
        category: { column: 'written_at', period: 'fortnight' as never },
        metrics: [{ aggregate: 'count' }],
      })
    ).rejects.toThrow('fortnight is not a period.')
    expect(db.said).toEqual([])
  })
})

describe('a change against the period before', () => {
  const asked = {
    schema: 'newsroom',
    table: 'articles',
    column: 'written_at',
    period: 'month',
  } as const

  test('is one statement, of the same stretch of the period before', async () => {
    const db = recorder()
    await readChange(db, { ...asked, metric: { column: 'words', aggregate: 'sum' } })
    expect(db.said).toHaveLength(1)
    const [read] = db.said
    expect(read).toContain(
      `sum("words") filter (where "written_at" >= date_trunc('month', now()) and "written_at" < now()) as "current"`
    )
    expect(read).toContain(
      `sum("words") filter (where "written_at" >= date_trunc('month', now()) - interval '1 month' and "written_at" < date_trunc('month', now()) - interval '1 month' + (now() - date_trunc('month', now()))) as "previous"`
    )
    expect(db.given[0]).toEqual([])
  })

  test('answers a count as an integer, and nothing where no row answers', async () => {
    const db = recorder()
    expect(await readChange(db, { ...asked, metric: { aggregate: 'count' } })).toEqual({
      current: null,
      previous: null,
    })
    expect(db.said[0]).toContain(
      `cast(count(*) filter (where "written_at" >= date_trunc('month', now()) and "written_at" < now()) as int) as "current"`
    )
  })

  test('is refused where the period is not one', async () => {
    const db = recorder()
    await expect(
      readChange(db, { ...asked, period: 'fortnight' as never, metric: { aggregate: 'count' } })
    ).rejects.toThrow('fortnight is not a period.')
    expect(db.said).toEqual([])
  })
})

describe('a histogram', () => {
  const asked = { schema: 'newsroom', table: 'articles', column: 'words', buckets: 4 }

  /** A database that answers the bounds of a column, and then the buckets it is spread over. */
  function spread(low: unknown, high: unknown, buckets: Record<string, unknown>[] = []) {
    const db = recorder()
    const answer = db.query
    db.query = (async (text: string, params: unknown[] = []) => {
      await answer(text, params)
      const rows = text.includes('min(') ? [{ low, high }] : buckets
      return { rows, fields: [], command: 'SELECT', rowCount: rows.length }
    }) as typeof db.query
    return db
  }

  test('spreads the values over equal buckets, and a bucket with nothing in it is a zero', async () => {
    const db = spread('0', '100', [
      { bucket: 1, count: 3 },
      { bucket: 4, count: 1 },
    ])
    expect(await readHistogram(db, asked)).toEqual({
      low: 0,
      high: 100,
      width: 25,
      counts: [3, 0, 0, 1],
    })
    expect(db.said[0]).toContain('min("words") as "low"')
    expect(db.said[0]).toContain('max("words") as "high"')
    expect(db.said[1]).toContain('width_bucket("words"::numeric, $1::numeric, $2::numeric, 4)')
    expect(db.said[1]).toContain('"words" is not null')
    expect(db.said[1]).toContain('group by "bucket"')
    expect(db.said[1]).toContain('order by "bucket"')
    expect(db.given[1]).toEqual([0, 100])
  })

  test('is one bucket, where every value is the same one', async () => {
    const db = spread(7, 7, [{ count: 5 }])
    expect(await readHistogram(db, asked)).toEqual({ low: 7, high: 7, width: 0, counts: [5] })
    expect(db.said[1]).toContain('count(*)::int as "count"')
    expect(db.said[1]).not.toContain('width_bucket')
  })

  test('is nothing, where no row holds a number', async () => {
    const db = spread(null, null)
    expect(await readHistogram(db, asked)).toEqual({ low: null, high: null, width: 0, counts: [] })
    expect(db.said).toHaveLength(1)
  })

  test('holds the buckets to between two and fifty', async () => {
    expect((await readHistogram(spread(0, 10), { ...asked, buckets: 500 })).counts).toHaveLength(50)
    expect((await readHistogram(spread(0, 10), { ...asked, buckets: 0 })).counts).toHaveLength(2)
  })
})

describe('the name a metric is answered under', () => {
  test('is the count, or the aggregate and its column', () => {
    expect(metricName({ aggregate: 'count' })).toBe('count')
    expect(metricName({ column: 'words', aggregate: 'sum' })).toBe('sum_words')
    expect(metricName({ column: 'words', aggregate: 'avg' })).toBe('avg_words')
  })
})

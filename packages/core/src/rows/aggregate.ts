import { type RawBuilder, sql, type SqlBool } from 'kysely'
import type { Db } from '../db.ts'
import { type Asked, predicate } from './conditions.ts'
import { k, tableOf } from './k.ts'
import { groupText, run } from './query.ts'

/**
 * What a widget adds up: the rows of one relation, under the reader's own filter and row
 * security, grouped by a column and added up by PostgreSQL. A group is named by the text of
 * its column, as `readGroups` names one, so the condition that finds the rows of a group is
 * the same text the group is named by.
 *
 * A column of a large table may hold a value of its own in every row: the groups are read as
 * far as `upTo`, and `more` says that there are others. A sum or an average of an exact
 * number is answered as PostgreSQL's numeric, which the drivers hand over as text, as a
 * cell of a grid is.
 */

/** How a metric adds its column up. */
export const aggregates = ['count', 'sum', 'avg', 'min', 'max'] as const
export type Aggregate = (typeof aggregates)[number]

/** What a widget adds up: a column of the relation, and how. A count of rows is of no column. */
export interface Metric {
  column?: string | null
  aggregate: Aggregate
}

/** The name a metric is answered under: `count`, or its aggregate and its column. */
export const metricName = (metric: Metric): string =>
  metric.aggregate === 'count' ? 'count' : `${metric.aggregate}_${metric.column}`

/** How a period gathers the moments of a column: by the day, the week, the month, the quarter or the year. */
export const periods = ['day', 'week', 'month', 'quarter', 'year'] as const
export type Period = (typeof periods)[number]

/** A period as PostgreSQL's own functions name one; refused where it is not one of them. */
const periodOf = (period: unknown): Period => {
  if (!(periods as readonly unknown[]).includes(period))
    throw new Error(`${String(period)} is not a period.`)
  return period as Period
}

/** How long the period before a period is, as PostgreSQL writes an interval. */
const before: Record<Period, string> = {
  day: '1 day',
  week: '1 week',
  month: '1 month',
  quarter: '3 months',
  year: '1 year',
}

/** How the rows of a read are grouped: by the text of a column, or by the period a moment of it falls in. */
export interface Grouping {
  column: string
  period?: Period
}

/** What an aggregate read asks: the rows a widget is drawn from, how they are grouped, what is added up. */
export interface AggregateQuery extends Asked {
  /** The column, or the period of a column, the rows are grouped by; none where one number is asked for. */
  category?: string | Grouping | null
  /** The column that splits each category into series; none for one series. */
  series?: string | null
  metrics: Metric[]
  /**
   * How the groups are ordered: `category`, `series`, or the name of a metric
   * (`metricName`); a leading `-` sorts descending. Each is a name the answer holds, not a
   * column of the relation: a column that is neither grouped nor added up cannot order it.
   */
  sort?: string[]
}

/** The aggregates of a column, by name: what each asks of it. */
const added: Record<
  Exclude<Aggregate, 'count'>,
  (column: RawBuilder<unknown>) => RawBuilder<unknown>
> = {
  sum: (column) => sql`sum(${column})`,
  avg: (column) => sql`avg(${column})`,
  min: (column) => sql`min(${column})`,
  max: (column) => sql`max(${column})`,
}

/** A metric as the aggregate that answers it, and nothing else around it. */
const inner = (metric: Metric): RawBuilder<unknown> => {
  if (metric.aggregate === 'count') return sql`count(*)`
  if (!metric.column) throw new Error(`A ${metric.aggregate} is of a column.`)
  return added[metric.aggregate](sql.id(metric.column))
}

/** A metric as the expression that answers it. A column is one name, whatever it is called. */
const of = (metric: Metric): RawBuilder<unknown> =>
  metric.aggregate === 'count' ? sql`${inner(metric)}::int` : inner(metric)

/** The key a group is named by; none where nothing is grouped. */
const keyOf = (grouping: string | Grouping | null | undefined): RawBuilder<string> | null => {
  if (!grouping) return null
  if (typeof grouping === 'string') return groupText(grouping)
  if (!grouping.period) return groupText(grouping.column)
  // A moment is taken in the session's own time zone, as the periods of a change are.
  return sql<string>`cast(date_trunc(${sql.lit(periodOf(grouping.period))}, ${sql.id(grouping.column)}::timestamp) as text)`
}

/**
 * The groups of a relation by a column, and what each adds up to, counted by PostgreSQL
 * under the reader's own rights and the reader's own filter: a group the reader may not read
 * is not counted at all. Without a category the answer is one row, the totals of every row
 * the filter allows; without a series each category is one row.
 */
export async function readAggregate(db: Db, q: AggregateQuery, upTo = 500) {
  if (!q.metrics.length) throw new Error('An aggregate read adds up at least one thing.')
  const category = keyOf(q.category)
  const series = q.series ? groupText(q.series) : null
  // Each metric is answered under a name of its own, so that one answer is not taken for another.
  const names = q.metrics.map(metricName)
  if (new Set(names).size !== names.length)
    throw new Error('Two metrics are answered under one name: add up each column once.')
  // biome-ignore lint/suspicious/noExplicitAny: the columns are the installation's
  const selected: any[] = [
    ...(category ? [category.as('category')] : []),
    ...(series ? [series.as('series')] : []),
    ...q.metrics.map((metric, at) => of(metric).as(names[at]!)),
  ]
  let rows = k.selectFrom(tableOf(q.schema, q.table)).where(predicate(q)).select(selected)
  // A group with no key is no group: as `readGroups` leaves out the rows whose column is empty.
  for (const key of [category, series])
    if (key) rows = rows.where(sql<SqlBool>`${key} is not null`).groupBy(key)
  for (const name of q.sort ?? [])
    rows = rows.orderBy(sql.id(name.replace(/^-/, '')), (o) =>
      (name.startsWith('-') ? o.desc() : o.asc()).nullsLast()
    )
  const found = await run(db, rows.limit(upTo + 1))
  return { groups: found.rows.slice(0, upTo), more: found.rows.length > upTo }
}

/** What a change against the period before asks: one number since the period began, and the same number over as much of the period before. */
export interface ChangeQuery extends Asked {
  /** The column that says which period a row belongs to: a date or a moment. */
  column: string
  period: Period
  metric: Metric
}

/**
 * What a metric comes to since the period began, and what it came to over the same stretch
 * of the period before: a month three days old is held against the first three days of the
 * month before, and not against the whole of it. The periods are cut from PostgreSQL's own
 * clock, in the session's time zone, and a row of a moment that is yet to come is counted in
 * neither. A sum of no rows is not a zero: it is nothing.
 */
export async function readChange(db: Db, q: ChangeQuery) {
  const period = periodOf(q.period)
  const column = sql.id(q.column)
  const start = sql`date_trunc(${sql.lit(period)}, now())`
  const earlier = sql`${start} - interval ${sql.lit(before[period])}`
  const end = sql`${earlier} + (now() - ${start})`
  const value = (where: RawBuilder<SqlBool>) => {
    const one = sql`${inner(q.metric)} filter (where ${where})`
    // A count is answered as an integer, as every count is.
    return q.metric.aggregate === 'count' ? sql`cast(${one} as int)` : one
  }
  const found = await run<{ current: unknown; previous: unknown }>(
    db,
    k
      .selectFrom(tableOf(q.schema, q.table))
      .where(predicate(q))
      .select([
        value(sql`${column} >= ${start} and ${column} < now()`).as('current'),
        value(sql`${column} >= ${earlier} and ${column} < ${end}`).as('previous'),
      ])
  )
  const row = found.rows[0]
  return { current: row?.current ?? null, previous: row?.previous ?? null }
}

/** What a histogram asks: the column whose values it spreads, and over how many buckets. */
export interface HistogramQuery extends Asked {
  column: string
  /** The buckets it spreads over; between two and fifty. */
  buckets: number
}

/** How the values of a column are spread: between which values, and how many rows fall in each bucket. */
export interface Histogram {
  /** The lowest value and the highest; nothing where no row holds a number. */
  low: number | null
  high: number | null
  /** How wide a bucket is; nothing where every value is the same one. */
  width: number
  /** How many rows fall in each bucket, from the lowest up. */
  counts: number[]
}

/**
 * How the values of a column are spread over equal buckets between the lowest of them and
 * the highest: the count of each bucket, as PostgreSQL's own `width_bucket` divides them. A
 * row whose value is not there is left out, and a bucket with no row in it is a zero — a
 * spread says where nothing is as well as where something is. A column of one value is one
 * bucket.
 */
export async function readHistogram(db: Db, q: HistogramQuery): Promise<Histogram> {
  const buckets = Math.min(50, Math.max(2, Math.round(q.buckets)))
  const column = sql.id(q.column)
  const rows = k.selectFrom(tableOf(q.schema, q.table)).where(predicate(q))
  const bounds = await run<{ low: unknown; high: unknown }>(
    db,
    rows.select([sql`min(${column})`.as('low'), sql`max(${column})`.as('high')])
  )
  // No row holds a number where the lowest of them is nothing: `Number(null)` is a zero.
  const number = (value: unknown) =>
    value === null || value === undefined ? Number.NaN : Number(value)
  const low = number(bounds.rows[0]?.low)
  const high = number(bounds.rows[0]?.high)
  if (!Number.isFinite(low) || !Number.isFinite(high))
    return { low: null, high: null, width: 0, counts: [] }
  if (low === high) {
    const found = await run<{ count: number }>(
      db,
      rows.where(sql<SqlBool>`${column} is not null`).select(sql`count(*)::int`.as('count'))
    )
    return { low, high, width: 0, counts: [Number(found.rows[0]?.count ?? 0)] }
  }
  // The values are spread as exact numbers, whatever the column holds them as, and the
  // lowest and the highest are held to the first bucket and the last.
  const bucket = sql<number>`least(greatest(width_bucket(${column}::numeric, ${low}::numeric, ${high}::numeric, ${sql.lit(buckets)}), 1), ${sql.lit(buckets)})`
  const found = await run<{ bucket: number; count: number }>(
    db,
    rows
      .where(sql<SqlBool>`${column} is not null`)
      .select([bucket.as('bucket'), sql`count(*)::int`.as('count')])
      // The buckets are grouped and ordered as the answer names them, so that the bounds
      // are asked for once.
      .groupBy('bucket')
      .orderBy('bucket')
  )
  const counts = Array.from({ length: buckets }, () => 0)
  for (const row of found.rows)
    if (row.bucket >= 1 && row.bucket <= buckets) counts[row.bucket - 1] = Number(row.count)
  return { low, high, width: (high - low) / buckets, counts }
}

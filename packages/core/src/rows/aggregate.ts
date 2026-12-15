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

/** What an aggregate read asks: the rows a widget is drawn from, how they are grouped, what is added up. */
export interface AggregateQuery extends Asked {
  /** The column the rows are grouped by; none where one number is asked for. */
  category?: string | null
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

/** A metric as the expression that answers it. A column is one name, whatever it is called. */
const of = (metric: Metric): RawBuilder<unknown> => {
  if (metric.aggregate === 'count') return sql`count(*)::int`
  if (!metric.column) throw new Error(`A ${metric.aggregate} is of a column.`)
  return added[metric.aggregate](sql.id(metric.column))
}

/**
 * The groups of a relation by a column, and what each adds up to, counted by PostgreSQL
 * under the reader's own rights and the reader's own filter: a group the reader may not read
 * is not counted at all. Without a category the answer is one row, the totals of every row
 * the filter allows; without a series each category is one row.
 */
export async function readAggregate(db: Db, q: AggregateQuery, upTo = 500) {
  if (!q.metrics.length) throw new Error('An aggregate read adds up at least one thing.')
  const category = q.category ? groupText(q.category) : null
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

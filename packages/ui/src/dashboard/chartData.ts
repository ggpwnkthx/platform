import { type Metric, metricName } from '@platform/core'
import { metricLabel, type Widget } from './model.ts'

/**
 * What a chart is drawn from, as Recharts is given it: one row for each category, and the
 * series each row holds. A value is a number, or nothing where there is none — PostgreSQL's
 * exact numbers come as text, and a sum or an average of no rows is not a zero a line may
 * pass through.
 */

/** One thing a chart draws: a bar, a line, a slice — the key its values are under, and what it is called. */
export interface Series {
  key: string
  /** What it is called in the legend and in the tooltip. */
  label: string
}

export interface ChartData {
  rows: Record<string, string | number | null>[]
  series: Series[]
}

/** A value as a chart draws it. */
const number = (value: unknown): number | null =>
  value === null || value === undefined || value === '' ? null : Number(value)

const text = (value: unknown): string => String(value ?? '')

/**
 * The rows and the series of a chart, from the groups PostgreSQL answered with. Without a
 * series each metric is a series of its own, across the categories. With one, each category
 * is a row and each of its series a key of that row, so that the chart draws one mark for
 * each series of a category. A pie is of one metric: a slice for each category.
 */
export function chartData(
  widget: Widget,
  groups: readonly Record<string, unknown>[],
  column: (name: string) => string
): ChartData {
  const metrics = widget.metrics ?? []
  const label = (metric: Metric) => metricLabel(metric, column)
  if (widget.kind === 'pie') {
    const metric = metrics[0]
    return {
      rows: groups.map((one) => ({
        category: text(one.category),
        value: metric ? number(one[metricName(metric)]) : null,
      })),
      series: [{ key: 'value', label: metric ? label(metric) : '' }],
    }
  }
  if (!widget.series?.column) {
    return {
      rows: groups.map((one) => ({
        category: text(one.category),
        ...Object.fromEntries(
          metrics.map((metric) => [metricName(metric), number(one[metricName(metric)])])
        ),
      })),
      series: metrics.map((metric) => ({ key: metricName(metric), label: label(metric) })),
    }
  }
  const names = [...new Set(groups.map((one) => text(one.series)))]
  const keys = names.flatMap((name) =>
    metrics.map((metric) => ({ name, metric, key: `${name} · ${metricName(metric)}` }))
  )
  // A group is found by its category and its series: a text cannot hold a NUL, so the two
  // are told apart by one.
  const held = new Map(groups.map((one) => [`${text(one.category)}\u0000${text(one.series)}`, one]))
  const categories = [...new Set(groups.map((one) => text(one.category)))]
  return {
    rows: categories.map((category) => ({
      category,
      ...Object.fromEntries(
        keys.map(({ name, metric, key }) => [
          key,
          number(held.get(`${category}\u0000${name}`)?.[metricName(metric)]),
        ])
      ),
    })),
    series: keys.map(({ key, name, metric }) => ({
      key,
      label: metrics.length > 1 ? `${name} · ${label(metric)}` : name,
    })),
  }
}

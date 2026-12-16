import {
  type Aggregate,
  type AggregateQuery,
  type Catalog,
  type ChangeQuery,
  type Condition,
  type DashboardEntry,
  type DashboardRow,
  type Filter,
  type HistogramQuery,
  isRelationOperator,
  maxHops,
  type Metric,
  metricName,
  operators,
  type Period,
  periods,
  type RoleInfo,
  type TableColumn,
  valueless,
} from '@platform/core'
import * as v from 'valibot'
import type { Field } from '../data/records.ts'
import type { Asked } from '../data/rows.ts'
import { filterFields, readable, type Row, type Table } from '../data/table.ts'
import { isGrouped, kindOf, parts as widgetParts } from './kinds.ts'

/**
 * What a dashboard is made of, as the interface reads what was saved. A definition is an
 * object with a `widgets` array; a widget names the relation it is drawn from, and names a
 * column only as the value of a key `column`, so that PostgreSQL can tell who may read what
 * it names. What the interface does not know is left out of what it reads, and what it
 * cannot read at all is read as nothing rather than refused.
 */

/** How a widget's rows or groups are ordered: by a column, or by one of its metrics. */
export interface Order {
  column?: string
  /** Which of the widget's metrics, counted from the first. */
  metric?: number
  descending?: boolean
}

/** A relation by its two names: the one a widget is drawn from, or the one a link leads to. */
export interface Relation {
  schema: string
  table: string
}

/** What one of a widget's metrics adds up, and the rows it is narrowed to. */
export type WidgetMetric = Metric & { filter?: Filter }

/** Where a card of words leads: a relation, or another dashboard. */
export interface Link {
  label?: string
  relation?: Relation
  dashboard?: string
}

/**
 * What a widget is drawn with: the legend that names its series, the lines its marks stand
 * on, and the tip that follows the pointer. Each is what it usually is where it is not
 * said, and a reader may choose otherwise for themselves without the dashboard changing
 * (`options.ts`).
 */
export interface Options {
  legend?: boolean
  grid?: boolean
  tooltip?: boolean
}

/** A widget, as the interface reads it. */
export interface Widget {
  id: string
  name: string
  /** What draws it: a `stat`, a `table`, a chart, or a card of words. */
  kind: string
  /** The relation it is drawn from; a card of words is drawn from none. */
  relation?: Relation
  /** What holds the rows it is drawn from: the filter of a list, word for word. */
  filter?: Filter
  /** The column its rows are grouped by. */
  category?: { column: string } | null
  /** The column that splits each category into series. */
  series?: { column: string } | null
  /** What it adds up. */
  metrics?: WidgetMetric[]
  sort?: Order[]
  /** The columns a table shows, in their order; every column it may show where it names none. */
  columns?: { column: string }[]
  /** The most rows, or groups, it reads. */
  limit?: number
  /** How wide it is drawn, of the twelve columns of the page. */
  span?: number
  /** Whether the marks of a bar or an area stand on one another. */
  stacked?: boolean
  /** Whether the bars run across the card, for names that are long. */
  horizontal?: boolean
  /** Whether a pie is drawn as a ring, with the whole of it in the middle. */
  donut?: boolean
  /** The line behind a stat's number: the column of moments it is drawn from, and the period it is counted by. */
  trend?: { column: string; period: Period }
  /** What a card of words says. */
  body?: string
  /** Where a card of words leads. */
  link?: Link
  /** What a progress is measured against. */
  target?: number
  /** The column of moments that says which period a row belongs to. */
  at?: { column: string }
  /** The period a change is measured over. */
  period?: Period
  /** Which way of a change is the better one. */
  better?: 'up' | 'down'
  /** The column that says what a row is called. */
  label?: { column: string }
  /** The numbers a row is drawn at along the bottom, and up the side. */
  x?: { column: string }
  y?: { column: string }
  /** Over how many buckets a histogram spreads its column. */
  buckets?: number
  /** What it is drawn with, where that is not what it usually is. */
  options?: Options
}

/** A widget that is drawn from a relation, as every widget but a card of words is. */
export type DrawnWidget = Widget & { relation: Relation }

/** Whether a widget names a relation to be drawn from. */
export const ofRelation = (widget: Widget): widget is DrawnWidget => !!widget.relation

/** A widget of a dashboard, as the page draws it: what it is called, and what it is where it could be read. */
export interface Drawn {
  /** What tells one widget from another on the page: where it stands, and the id it was given. */
  key: string
  name: string
  widget: Widget | null
  /** The widget as it was saved, which is written again where the interface cannot read it. */
  raw: unknown
}

const conditionOf = (hops: number): v.GenericSchema<Condition> =>
  v.object({
    column: v.string(),
    op: v.picklist(operators),
    value: v.unknown(),
    ...(hops > 0 ? { where: v.optional(conditionOf(hops - 1)) } : {}),
  }) as v.GenericSchema<Condition>
const filter = v.object({
  groups: v.array(v.object({ any: v.boolean(), conditions: v.array(conditionOf(maxHops)) })),
})

/**
 * A filter as it was kept, as far as it is one; nothing where it is not. A reader's own
 * choices are kept beside the dashboard they are of, and are read as what a widget's filter
 * is read: every group is asked, and a condition follows as many relations as a widget's.
 */
export function readFilter(value: unknown): Filter | null {
  const read = v.safeParse(filter, value)
  return read.success ? (read.output as Filter) : null
}
const named = v.object({ column: v.string() })
const relation = v.object({ schema: v.string(), table: v.string() })
const metric = v.object({
  column: v.optional(v.nullable(v.string())),
  aggregate: v.picklist(['count', 'sum', 'avg', 'min', 'max']),
  filter: v.optional(filter),
})
const order = v.object({
  column: v.optional(v.string()),
  metric: v.optional(v.number()),
  descending: v.optional(v.boolean()),
})
const link = v.object({
  label: v.optional(v.string()),
  relation: v.optional(relation),
  dashboard: v.optional(v.string()),
})
const options = v.object({
  legend: v.optional(v.boolean()),
  grid: v.optional(v.boolean()),
  tooltip: v.optional(v.boolean()),
})
const widget: v.GenericSchema<Widget> = v.object({
  id: v.string(),
  name: v.string(),
  kind: v.string(),
  relation: v.optional(relation),
  filter: v.optional(filter),
  category: v.optional(v.nullable(named)),
  series: v.optional(v.nullable(named)),
  metrics: v.optional(v.array(metric)),
  sort: v.optional(v.array(order)),
  columns: v.optional(v.array(named)),
  limit: v.optional(v.number()),
  span: v.optional(v.number()),
  stacked: v.optional(v.boolean()),
  horizontal: v.optional(v.boolean()),
  donut: v.optional(v.boolean()),
  trend: v.optional(v.object({ column: v.string(), period: v.picklist(periods) })),
  body: v.optional(v.string()),
  link: v.optional(link),
  target: v.optional(v.number()),
  at: v.optional(named),
  period: v.optional(v.picklist(periods)),
  better: v.optional(v.picklist(['up', 'down'])),
  label: v.optional(named),
  x: v.optional(named),
  y: v.optional(named),
  buckets: v.optional(v.number()),
  options: v.optional(options),
})

/**
 * The widgets a saved definition holds. Null where what was saved is not a list of widgets
 * at all; a widget that cannot be read is one with no widget to draw, under the name it was
 * given where it has one. A widget that is drawn from a relation and names none is one that
 * cannot be read either.
 */
export function readWidgets(definition: unknown): Drawn[] | null {
  const held = (definition as { widgets?: unknown } | null)?.widgets
  if (!Array.isArray(held)) return null
  return held.map((one, at) => {
    const read = v.safeParse(widget, one)
    if (read.success && (read.output.kind === 'text' || read.output.relation))
      return {
        key: `${at}:${read.output.id}`,
        name: read.output.name,
        widget: read.output,
        raw: one,
      }
    const name = (one as { name?: unknown } | null)?.name
    return {
      key: `${at}`,
      name: typeof name === 'string' ? name : 'A widget',
      widget: null,
      raw: one,
    }
  })
}

/** A widget as the builder holds it, in the place it stands. */
export const drawnOf = (widget: Widget, at: number): Drawn => ({
  key: `${at}:${widget.id}`,
  name: widget.name,
  widget,
  raw: widget,
})

/** How a widget's rows are ordered, as the names a read of rows is sorted by. */
export function rowSort(widget: Widget): string[] {
  return (widget.sort ?? []).flatMap((one) =>
    one.column ? [one.descending ? `-${one.column}` : one.column] : []
  )
}

/**
 * How a widget's groups are ordered, as the names the answer holds: `category`, `series`,
 * or the name of a metric. A column that is neither the category nor the series is not in
 * the answer, and orders nothing.
 */
export function answerSort(widget: Widget): string[] {
  const metrics = widget.metrics ?? []
  const named = (one: Order): string | undefined => {
    if (one.column) {
      if (one.column === widget.category?.column) return 'category'
      if (one.column === widget.series?.column) return 'series'
      return undefined
    }
    const metric = one.metric === undefined ? undefined : metrics[one.metric]
    return metric ? metricName(metric) : undefined
  }
  return (widget.sort ?? []).flatMap((one) => {
    const name = named(one)
    return name ? [one.descending ? `-${name}` : name] : []
  })
}

/** The most a widget reads: what it asks for, held between one and what a widget holds. */
export function bound(widget: Widget, usual: number, most = 1000): number {
  const asked = widget.limit
  return typeof asked === 'number' && Number.isFinite(asked)
    ? Math.min(most, Math.max(1, Math.round(asked)))
    : usual
}

/** A number held between a fewest and a most; what is usual where it is not a number. */
function between(asked: unknown, usual: number, fewest: number, most: number): number {
  return typeof asked === 'number' && Number.isFinite(asked)
    ? Math.min(most, Math.max(fewest, Math.round(asked)))
    : usual
}

/**
 * What holds the rows a widget is drawn from: the widget's own filter, what one of its
 * metrics adds to it, and the scope a reader has laid over the relation. Every group is
 * asked, so each is kept as it is.
 */
const heldTo = (widget: Widget, metric?: WidgetMetric, scope?: Filter): Filter => ({
  groups: [
    ...(widget.filter?.groups ?? []),
    ...(metric?.filter?.groups ?? []),
    ...(scope?.groups ?? []),
  ],
})

/** What a widget that adds up asks of its relation: its groups, as the widget says. */
export function aggregateOf(widget: DrawnWidget, scope?: Filter): AggregateQuery {
  return {
    schema: widget.relation.schema,
    table: widget.relation.table,
    filter: heldTo(widget, undefined, scope),
    category: widget.category?.column ?? null,
    series: widget.series?.column ?? null,
    metrics: widget.metrics ?? [],
    sort: answerSort(widget),
  }
}

/** What a widget that adds up to one number asks of its relation: the totals, ungrouped, of one metric where one is named. */
export function totalsOf(
  widget: DrawnWidget,
  metric?: WidgetMetric,
  scope?: Filter
): AggregateQuery {
  const asked = aggregateOf(widget, scope)
  return {
    schema: asked.schema,
    table: asked.table,
    filter: metric ? heldTo(widget, metric, scope) : asked.filter,
    category: null,
    series: null,
    metrics: metric ? [metric] : asked.metrics,
    sort: [],
  }
}

/**
 * What the line behind a stat's number is drawn from: its first metric, by the periods of
 * a column of moments, the latest first. Null where it has no line.
 */
export function trendOf(widget: DrawnWidget, scope?: Filter): AggregateQuery | null {
  const trend = widget.trend
  const metric = widget.metrics?.[0]
  if (!trend || !metric) return null
  return {
    schema: widget.relation.schema,
    table: widget.relation.table,
    filter: heldTo(widget, metric, scope),
    category: { column: trend.column, period: trend.period },
    metrics: [metric],
    sort: ['-category'],
  }
}

/** What a change against the period before asks of its relation: one metric, over a period. */
export function changeOf(widget: DrawnWidget, scope?: Filter): ChangeQuery {
  return {
    schema: widget.relation.schema,
    table: widget.relation.table,
    filter: heldTo(widget, undefined, scope),
    column: widget.at?.column ?? '',
    period: widget.period ?? 'month',
    metric: widget.metrics?.[0] ?? { aggregate: 'count' },
  }
}

/** What a histogram asks of its relation: the column it spreads, over how many buckets. */
export function histogramOf(widget: DrawnWidget, scope?: Filter): HistogramQuery {
  return {
    schema: widget.relation.schema,
    table: widget.relation.table,
    filter: heldTo(widget, undefined, scope),
    column: widget.x?.column ?? '',
    buckets: between(widget.buckets, 10, 2, 50),
  }
}

/** What a widget of rows asks of its relation: the columns it shows, what holds the rows, and how many. */
export function rowsOf(
  widget: DrawnWidget,
  t: Table,
  scope?: Filter
): { shown: TableColumn[]; asked: Asked; limit: number } {
  const mayRead = readable(t)
  const named = widget.columns?.map((one) => one.column) ?? []
  const shown = named.length
    ? named.flatMap((name) => mayRead.filter((c) => c.name === name))
    : mayRead.filter((c) => !c.system && c.views.list !== 'hide')
  const asked: Asked = {
    filter: heldTo(widget, undefined, scope),
    search: '',
    sort: rowSort(widget),
  }
  return { shown, asked, limit: bound(widget, 100) }
}

/** What a widget of rows is read with: the columns, what holds the rows, and how many. */
interface RowsAsked {
  columns: string[]
  asked: Asked
  limit: number
}

/** The columns of a table a widget names that the reader may read. */
const readableNames = (t: Table, names: (string | undefined)[]): string[] => {
  const mayRead = readable(t)
  return [
    ...new Set(
      names.flatMap((name) => (name && mayRead.some((c) => c.name === name) ? [name] : []))
    ),
  ]
}

/**
 * What a scatter plot asks of its relation: the two numbers of each row, what names the row
 * and what splits the rows into series, as far as the reader may read them. The rows are
 * read from the left of the plot to the right, so that the same points are drawn of the
 * same rows each time.
 */
export function pointsOf(widget: DrawnWidget, t: Table, scope?: Filter): RowsAsked {
  const columns = readableNames(t, [
    widget.x?.column,
    widget.y?.column,
    widget.label?.column,
    widget.series?.column,
  ])
  const asked: Asked = {
    filter: heldTo(widget, undefined, scope),
    search: '',
    sort: [widget.x?.column, widget.y?.column].flatMap((name) => (name ? [name] : [])),
  }
  return { columns, asked, limit: bound(widget, 500, 2000) }
}

/**
 * What a list of recent rows asks of its relation: what each row is called, and when it
 * belongs, newest first; and the key, where the reader may read it, for the page a row
 * opens.
 */
export function recentOf(widget: DrawnWidget, t: Table, scope?: Filter): RowsAsked {
  const columns = readableNames(t, ['id', widget.label?.column, widget.at?.column])
  const asked: Asked = {
    filter: heldTo(widget, undefined, scope),
    search: '',
    sort: widget.at?.column ? [`-${widget.at.column}`] : [],
  }
  return { columns, asked, limit: bound(widget, 10, 100) }
}

/** How wide a widget is drawn, of the twelve columns of the page: what it asks, or what its kind is given. */
export function spanOf(widget: Widget): number {
  const asked = widget.span
  return typeof asked === 'number' && Number.isFinite(asked)
    ? Math.min(12, Math.max(1, Math.round(asked)))
    : (kindOf(widget.kind)?.span ?? 12)
}

/** What a relation is kept under by a reader who narrows it: its two names, as one word. */
export const relationKey = (relation: Relation): string => `${relation.schema}.${relation.table}`

/**
 * The relations a dashboard's widgets are drawn from, each once, in the order they are
 * first drawn from. A card of words is drawn from none, and one that could not be read
 * has no relation to narrow.
 */
export function relationsOf(widgets: readonly Drawn[]): Relation[] {
  const seen = new Set<string>()
  return widgets.flatMap((one) => {
    const relation = one.widget?.relation
    if (!relation?.schema || !relation.table) return []
    const key = relationKey(relation)
    if (seen.has(key)) return []
    seen.add(key)
    return [relation]
  })
}

/** What a metric is called above its number. */
export function metricLabel(metric: Metric, column: (name: string) => string): string {
  const words: Record<Aggregate, string> = {
    count: 'Rows',
    sum: 'Sum of',
    avg: 'Average of',
    min: 'Minimum of',
    max: 'Maximum of',
  }
  return metric.aggregate === 'count' || !metric.column
    ? words.count
    : `${words[metric.aggregate]} ${column(metric.column)}`
}

/** What each operator says of a column, in words. */
const operatorWords: Record<string, string> = {
  eq: 'is',
  neq: 'is not',
  contains: 'contains',
  starts_with: 'starts with',
  ends_with: 'ends with',
  matches: 'matches',
  gt: 'is above',
  gte: 'is at least',
  lt: 'is below',
  lte: 'is at most',
  in: 'is one of',
  not_in: 'is none of',
  is_null: 'is empty',
  not_null: 'is not empty',
  has_any: 'has one of',
  has_none: 'has none of',
  has_all: 'has all of',
}

/** What a value is written as, in a few words. */
const fewWords = (value: unknown): string => {
  const values = Array.isArray(value) ? value : [value]
  const words = values
    .slice(0, 3)
    .map((one) => (typeof one === 'object' && one !== null ? JSON.stringify(one) : String(one)))
  return words.join(', ') + (values.length > 3 ? ` and ${values.length - 3} more` : '')
}

/** A filter in a few words, as the label of a metric says what narrows it. */
export function filterWords(filter: Filter | undefined, column: (name: string) => string): string {
  return (filter?.groups ?? [])
    .map((group) => {
      const conditions = group.conditions.map((one) => {
        const said = `${column(one.column)} ${operatorWords[one.op] ?? one.op}`
        return valueless.includes(one.op) || isRelationOperator(one.op)
          ? said
          : `${said} ${fewWords(one.value)}`
      })
      if (conditions.length < 2) return conditions[0] ?? ''
      return `(${conditions.join(group.any ? ' or ' : ' and ')})`
    })
    .filter(Boolean)
    .join(' and ')
}

/** What a metric is called above its number, and what narrows it. */
export function metricWords(metric: WidgetMetric, column: (name: string) => string): string {
  const narrowed = filterWords(metric.filter, column)
  return narrowed ? `${metricLabel(metric, column)} where ${narrowed}` : metricLabel(metric, column)
}

/** A part of the dashboards a reader is shown: what it is called, and which they are. */
export interface Part {
  title: string
  entries: DashboardEntry[]
}

/**
 * The dashboards a reader is shown, in the parts they are listed under: their own, those
 * shared with somebody, and — for an operator, who is shown every dashboard — the rest.
 */
export function partsOf(dashboards: readonly DashboardEntry[], me: string): Part[] {
  const parts: Part[] = [
    { title: 'Yours', entries: dashboards.filter((one) => one.created_by === me) },
    {
      title: 'Shared with you',
      entries: dashboards.filter((one) => one.created_by !== me && one.shared_with !== null),
    },
    {
      title: 'Others’',
      entries: dashboards.filter((one) => one.created_by !== me && one.shared_with === null),
    },
  ]
  return parts.filter((part) => part.entries.length > 0)
}

/** A row of a table widget: what it holds, and where it stood among the rows read. */
export type Placed = Row & { __row: number }

/**
 * The columns a widget's filter may ask of: the relation's own. A condition on the rows a
 * relation reaches names a column of another table, which the database's rule for a
 * dashboard reads as one the reader may not read. So a key is asked of its own column, and
 * the rows it points at are picked by name.
 */
export function ownFields(t: Table, catalog: Catalog): Field[] {
  return filterFields(t, catalog).map((field) =>
    field.reach ? { ...field, reach: { ...field.reach, fields: [] } } : field
  )
}

/** A dashboard as the builder holds it: what it is called, whom it is shared with, and its widgets. */
export interface Draft {
  name: string
  notes: string
  /** Nobody (null), PUBLIC ('public'), or a role by name. */
  shared_with: string | null
  widgets: Drawn[]
}

/** A dashboard that is not made yet. */
export const blankDraft = (): Draft => ({
  name: '',
  notes: '',
  shared_with: null,
  widgets: [],
})

/** The draft a saved dashboard is changed from; null where what it holds is not a list of widgets. */
export function draftOf(row: DashboardRow): Draft | null {
  const widgets = readWidgets(row.definition)
  return (
    widgets && {
      name: row.name,
      notes: row.notes ?? '',
      shared_with: row.shared_with,
      widgets,
    }
  )
}

/** The definition a draft is saved as: each widget as it is read, and each one that could not be read as it was saved. */
export const definitionOf = (draft: Draft): { widgets: unknown[] } => ({
  widgets: draft.widgets.map((one) => one.widget ?? one.raw),
})

/** An id for a new widget. */
export function newId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6]! & 0x0f) | 0x40
  bytes[8] = (bytes[8]! & 0x3f) | 0x80
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/** A widget the builder has not filled in yet. */
export const blankWidget = (): Widget => ({
  id: newId(),
  name: '',
  kind: 'table',
  relation: { schema: '', table: '' },
})

/** A second widget of the same kind, as the one given: its own id, and its name told from the first. */
export function copyOf(widget: Widget): Widget {
  const copy: Widget = structuredClone(widget)
  copy.id = newId()
  copy.name = widget.name.trim() ? `${widget.name.trim()} (copy)` : ''
  return copy
}

/** What is wrong with the metrics a widget adds up, in words. */
function metricsProblem(metrics: WidgetMetric[], what: string): string | null {
  if (!metrics.length) return `A ${what} adds up at least one thing.`
  if (metrics.some((one) => one.aggregate !== 'count' && !one.column))
    return 'Every sum, average, minimum and maximum is of a column.'
  if (new Set(metrics.map(metricName)).size !== metrics.length)
    return 'Each metric is added up once.'
  return null
}

/** What is wrong with a widget, in words; nothing where it may be saved. */
export function problemOfWidget(widget: Widget): string | null {
  if (!widget.name.trim()) return 'Name the widget.'
  // A card of words is drawn from no relation; every other widget is drawn from one.
  if (widget.kind !== 'text' && (!widget.relation?.schema || !widget.relation.table))
    return 'Choose the relation the widget is drawn from.'
  const metrics = widget.metrics ?? []
  /** What is wrong where a kind is of one metric. */
  const one = (what: string) =>
    metricsProblem(metrics, what) ?? (metrics.length === 1 ? null : `A ${what} is of one metric.`)
  const when = 'Choose the column that says when a row belongs to a period.'
  switch (widget.kind) {
    case 'text': {
      if (!widget.body?.trim()) return 'Write what the card says.'
      const link = widget.link
      if (!link) return null
      if (!link.relation && !link.dashboard) return 'Choose where the link leads, or leave it out.'
      if (link.relation && (!link.relation.schema || !link.relation.table))
        return 'Choose the relation the link leads to.'
      return null
    }
    case 'stat':
      return (
        metricsProblem(metrics, 'stat') ??
        (widget.trend && (!widget.trend.column || !widget.trend.period)
          ? 'A line behind a number is drawn from a column of moments, by a period.'
          : null)
      )
    case 'kpis':
      return metricsProblem(metrics, 'KPI row')
    case 'progress':
      return (
        one('progress') ??
        (typeof widget.target === 'number' && Number.isFinite(widget.target) && widget.target > 0
          ? null
          : 'Set the target it is measured against.')
      )
    case 'change':
      return (
        one('change') ??
        (!widget.at?.column
          ? when
          : periods.includes(widget.period as Period)
            ? null
            : 'Choose the period a change is measured over.')
      )
    case 'ratio':
      if (metrics.length !== 2) return 'A ratio is of two metrics.'
      if (metrics.some((one) => one.aggregate !== 'count' && one.aggregate !== 'sum'))
        return 'A ratio is of counts and sums.'
      return metricsProblem(metrics, 'ratio')
    case 'list':
      if (!widget.at?.column) return when
      return widget.label?.column ? null : 'Choose the column that names each row.'
    case 'histogram':
      return widget.x?.column ? null : 'Choose the column whose values are spread.'
    case 'scatter':
      if (!widget.x?.column) return 'Choose the column along the bottom.'
      return widget.y?.column ? null : 'Choose the column up the side.'
    case 'table':
      return null
    default:
      break
  }
  // What is drawn from the groups of a category: the charts of groups, the heatmap and the pivot.
  if (!isGrouped(widget.kind)) return null
  const problem = metricsProblem(metrics, 'chart')
  if (problem) return problem
  if (!widget.category?.column) return 'Choose the column the chart is grouped by.'
  if (widget.kind === 'pie') return metrics.length === 1 ? null : 'A pie is of one metric.'
  if (widget.kind === 'heatmap' || widget.kind === 'pivot') {
    if (!widget.series?.column) return 'Choose the column that splits each group into series.'
    return metrics.length === 1 ? null : `A ${widget.kind} is of one metric.`
  }
  return widget.stacked && !widget.series?.column ? 'A stacked chart is split into series.' : null
}

/** A widget of another kind: what that kind does not hold is left out of it. */
export function turnedTo(widget: Widget, kind: string): Widget {
  const keep = kindOf(kind)?.holds ?? []
  const next: Widget = { ...widget, kind }
  for (const part of widgetParts) if (!keep.includes(part)) delete next[part]
  // A card of words is drawn from no relation, and is narrowed by nothing.
  if (kind === 'text') {
    delete next.relation
    delete next.filter
  }
  return next
}

/** How many bytes a text is, as PostgreSQL counts it. */
const sizeOf = (text: string) => new TextEncoder().encode(text).length

/** What is wrong with a draft, in words; nothing where it may be saved. */
export function problemOf(draft: Draft): string | null {
  if (!draft.name.trim()) return 'Name the dashboard.'
  if (sizeOf(draft.name.trim()) > 128) return 'A dashboard’s name is 128 bytes at most.'
  if (sizeOf(draft.notes.trim()) > 1024) return 'The notes are 1,024 bytes at most.'
  for (const one of draft.widgets) {
    const problem = one.widget && problemOfWidget(one.widget)
    if (problem) return `The widget “${one.name}”: ${problem}`
  }
  if (sizeOf(JSON.stringify(definitionOf(draft))) > 262144)
    return 'The widgets come to more than a dashboard holds.'
  return null
}

/** Who a sharing is said to be with, in words. */
const sharedWith = (who: string | null): string =>
  who === null ? 'nobody' : who === 'public' ? 'everyone' : who

/** Whether two widgets are the same one, as they would be saved. */
const sameWidget = (a: Drawn, b: Drawn): boolean =>
  JSON.stringify(a.widget ?? a.raw) === JSON.stringify(b.widget ?? b.raw)

/** What saving a draft does, in words: one line for each thing it changes. */
export function said(saved: Draft | null, next: Draft): string[] {
  const named = (one: Drawn) => `“${one.name}”`
  // A dashboard that is not made yet is made with the widgets it holds, and says so: what
  // is said of a change is what a reader is shown before it runs, and a widget added to a
  // dashboard that is not there yet is not left out of it.
  if (!saved)
    return [
      `A dashboard named ${next.name.trim()} is made, shared with ${sharedWith(next.shared_with)}.`,
      ...next.widgets.map((one) => `The widget ${named(one)} is added.`),
    ]
  const lines: string[] = []
  const name = next.name.trim()
  const notes = next.notes.trim()
  if (saved.name !== name) lines.push(`It is named ${name}, not ${saved.name}.`)
  if (saved.notes !== notes)
    lines.push(notes ? 'Its notes are changed.' : 'Its notes are taken away.')
  if (saved.shared_with !== next.shared_with)
    lines.push(
      `It is shared with ${sharedWith(next.shared_with)}, not ${sharedWith(saved.shared_with)}.`
    )
  const sameId = (a: Drawn, b: Drawn) => !!a.widget && !!b.widget && a.widget.id === b.widget.id
  for (const one of next.widgets) {
    const was = saved.widgets.find((other) => sameId(other, one))
    if (was) {
      if (!sameWidget(was, one)) lines.push(`The widget ${named(one)} is changed.`)
    } else if (!saved.widgets.some((other) => sameWidget(other, one))) {
      lines.push(`The widget ${named(one)} is added.`)
    }
  }
  for (const was of saved.widgets) {
    if (!next.widgets.some((one) => sameId(was, one) || sameWidget(was, one)))
      lines.push(`The widget ${named(was)} is removed.`)
  }
  return lines
}

/** The platform's own groups: everybody's, so sharing with one of them is sharing with the world. */
const platformGroups = ['platform_core', 'platform_users', 'platform_admins']

/**
 * Who a dashboard may be shared with, as this reader may share it: nobody; a role they are a
 * member of; and, for an operator, everyone. A sharing the reader may no longer make is
 * listed too, so that it is seen and may be taken away.
 */
export function shareOptions(
  roles: readonly RoleInfo[],
  me: string,
  operator: boolean,
  current: string | null
): { value: string; label: string }[] {
  const options = [{ value: '', label: 'Nobody — only its maker' }]
  if (operator) options.push({ value: 'public', label: 'Everyone' })
  for (const role of roles) {
    if (role.name === me || role.name.startsWith('pg_') || platformGroups.includes(role.name))
      continue
    options.push({ value: role.name, label: role.login ? `${role.name} (a person)` : role.name })
  }
  if (current && !options.some((one) => one.value === current))
    options.push({ value: current, label: `${current} — you may not share with it now` })
  return options
}

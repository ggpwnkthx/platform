import {
  type Aggregate,
  type AggregateQuery,
  type Catalog,
  type Condition,
  type DashboardEntry,
  type DashboardRow,
  type Filter,
  maxHops,
  type Metric,
  metricName,
  operators,
  type RoleInfo,
  type TableColumn,
} from '@platform/core'
import * as v from 'valibot'
import type { Field } from '../data/records.ts'
import type { Asked } from '../data/rows.ts'
import { filterFields, readable, type Row, type Table } from '../data/table.ts'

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

/** A widget, as the interface reads it. */
export interface Widget {
  id: string
  name: string
  /** What draws it: a `stat`, a `table`, or a chart. */
  kind: string
  relation: { schema: string; table: string }
  /** What holds the rows it is drawn from: the filter of a list, word for word. */
  filter?: Filter
  /** The column its rows are grouped by. */
  category?: { column: string } | null
  /** The column that splits each category into series. */
  series?: { column: string } | null
  /** What it adds up. */
  metrics?: Metric[]
  sort?: Order[]
  /** The columns a table shows, in their order; every column it may show where it names none. */
  columns?: { column: string }[]
  /** The most rows, or groups, it reads. */
  limit?: number
  /** How wide it is drawn, of the twelve columns of the page. */
  span?: number
}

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
const named = v.object({ column: v.string() })
const metric = v.object({
  column: v.optional(v.nullable(v.string())),
  aggregate: v.picklist(['count', 'sum', 'avg', 'min', 'max']),
})
const order = v.object({
  column: v.optional(v.string()),
  metric: v.optional(v.number()),
  descending: v.optional(v.boolean()),
})
const widget: v.GenericSchema<Widget> = v.object({
  id: v.string(),
  name: v.string(),
  kind: v.string(),
  relation: v.object({ schema: v.string(), table: v.string() }),
  filter: v.optional(filter),
  category: v.optional(v.nullable(named)),
  series: v.optional(v.nullable(named)),
  metrics: v.optional(v.array(metric)),
  sort: v.optional(v.array(order)),
  columns: v.optional(v.array(named)),
  limit: v.optional(v.number()),
  span: v.optional(v.number()),
})

/**
 * The widgets a saved definition holds. Null where what was saved is not a list of widgets
 * at all; a widget that cannot be read is one with no widget to draw, under the name it was
 * given where it has one.
 */
export function readWidgets(definition: unknown): Drawn[] | null {
  const held = (definition as { widgets?: unknown } | null)?.widgets
  if (!Array.isArray(held)) return null
  return held.map((one, at) => {
    const read = v.safeParse(widget, one)
    if (read.success)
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

/** What a widget that adds up asks of its relation: its groups, as the widget says. */
export function aggregateOf(widget: Widget): AggregateQuery {
  return {
    schema: widget.relation.schema,
    table: widget.relation.table,
    filter: widget.filter ?? { groups: [] },
    category: widget.category?.column ?? null,
    series: widget.series?.column ?? null,
    metrics: widget.metrics ?? [],
    sort: answerSort(widget),
  }
}

/** What a widget that adds up to one number asks of its relation: the totals, ungrouped. */
export function totalsOf(widget: Widget): AggregateQuery {
  return { ...aggregateOf(widget), category: null, series: null, sort: [] }
}

/** What a widget of rows asks of its relation: the columns it shows, what holds the rows, and how many. */
export function rowsOf(
  widget: Widget,
  t: Table
): { shown: TableColumn[]; asked: Asked; limit: number } {
  const mayRead = readable(t)
  const named = widget.columns?.map((one) => one.column) ?? []
  const shown = named.length
    ? named.flatMap((name) => mayRead.filter((c) => c.name === name))
    : mayRead.filter((c) => !c.system && c.views.list !== 'hide')
  const asked: Asked = {
    filter: widget.filter ?? { groups: [] },
    search: '',
    sort: rowSort(widget),
  }
  return { shown, asked, limit: bound(widget, 100) }
}

/** The kinds of widget that draw what is added up: one for each way a chart draws it. */
export const chartKinds = ['bar', 'line', 'area', 'pie'] as const

/** Whether a kind of widget is one of the charts. */
export const isChart = (kind: string): boolean => (chartKinds as readonly string[]).includes(kind)

/** How wide a widget is drawn, of the twelve columns of the page: what it asks, or what its kind is given. */
export function spanOf(widget: Widget): number {
  const asked = widget.span
  return typeof asked === 'number' && Number.isFinite(asked)
    ? Math.min(12, Math.max(1, Math.round(asked)))
    : widget.kind === 'stat'
      ? 4
      : isChart(widget.kind)
        ? 6
        : 12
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

/** What is wrong with a widget, in words; nothing where it may be saved. */
export function problemOfWidget(widget: Widget): string | null {
  if (!widget.name.trim()) return 'Name the widget.'
  if (!widget.relation.schema || !widget.relation.table)
    return 'Choose the relation the widget is drawn from.'
  const metrics = widget.metrics ?? []
  const chart = isChart(widget.kind)
  if (widget.kind === 'stat' || chart) {
    if (!metrics.length)
      return chart ? 'A chart adds up at least one thing.' : 'A stat adds up at least one thing.'
    if (metrics.some((one) => one.aggregate !== 'count' && !one.column))
      return 'Every sum, average, minimum and maximum is of a column.'
    if (new Set(metrics.map(metricName)).size !== metrics.length)
      return 'Each metric is added up once.'
  }
  if (chart) {
    if (!widget.category?.column) return 'Choose the column the chart is grouped by.'
    if (widget.kind === 'pie' && metrics.length !== 1) return 'A pie is of one metric.'
  }
  return null
}

/** The parts of a widget beside its relation, its filter and its width. */
const widgetParts = ['category', 'series', 'metrics', 'sort', 'columns', 'limit'] as const
type Held = (typeof widgetParts)[number]

/** What each kind of widget holds: what another kind holds is left out of it. */
const held: Record<'stat' | 'table' | 'chart', readonly Held[]> = {
  stat: ['metrics'],
  table: ['columns', 'sort', 'limit'],
  chart: ['category', 'series', 'metrics', 'sort', 'limit'],
}

/** A widget of another kind: what that kind does not hold is left out of it. */
export function turnedTo(widget: Widget, kind: string): Widget {
  const keep = held[kind === 'stat' || kind === 'table' ? kind : 'chart']
  const next: Widget = { ...widget, kind }
  for (const part of widgetParts) if (!keep.includes(part)) delete next[part]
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
  if (!saved)
    return [
      `A dashboard named ${next.name.trim()} is made, shared with ${sharedWith(next.shared_with)}.`,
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
  const named = (one: Drawn) => `“${one.name}”`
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

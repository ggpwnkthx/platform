import {
  dashboardOf,
  dashboardsOf,
  type Filter,
  readAggregate,
  readChange,
  readHistogram,
  selectRows,
} from '@platform/core'
import { useQuery } from '@tanstack/react-query'
import { useAge, useRead } from '../app/read.ts'
import { type Asked, namesFor, rowQuery } from '../data/rows.ts'
import type { Row, Table } from '../data/table.ts'
import { refused, type Signed, useSession } from '../session/session.ts'
import {
  aggregateOf,
  bound,
  changeOf,
  type DrawnWidget,
  histogramOf,
  type Placed,
  pointsOf,
  recentOf,
  rowsOf,
  totalsOf,
  trendOf,
  type WidgetMetric,
} from './model.ts'
import { useScope } from './scope.tsx'

/**
 * What the dashboards are read with, as the reader: the list of them, one of them with its
 * widgets, and what a widget is drawn from. A widget reads its own rows or totals, so that
 * one widget's refusal leaves the rest of the dashboard drawn.
 *
 * Every read of a widget's relation is made within the scope the reader has laid over it
 * (`scope.tsx`), so that a reader's own narrowing is part of what is asked, and of the key
 * the answer is kept under.
 */

/** How many periods the line behind a number is drawn from. */
const TREND = 24

/** The dashboards the reader may see, without what they hold. */
export const useDashboards = () => useRead(['dashboards'], (s) => dashboardsOf(s.db))

/** One dashboard, with its widgets; null where the reader may not see it, or it is gone. */
export const useDashboard = (id: string) => useRead(['dashboard', id], (s) => dashboardOf(s.db, id))

/** What a widget that adds up to one number is drawn from: its totals, read as the reader. */
export function useTotals(widget: DrawnWidget, metric?: WidgetMetric) {
  const scope = useScope(widget.relation)
  return useRead(['widget', widget.id, 'totals', widget, metric, scope], (s) =>
    readAggregate(s.db, totalsOf(widget, metric, scope), bound(widget, 500))
  )
}

/** What each of a widget's metrics comes to, each of the rows it is narrowed to: one answer for each. */
export function useEach(widget: DrawnWidget) {
  const scope = useScope(widget.relation)
  const metrics = widget.metrics ?? []
  return useRead(['widget', widget.id, 'each', widget, scope], (s) =>
    Promise.all(metrics.map((metric) => readAggregate(s.db, totalsOf(widget, metric, scope), 1)))
  )
}

/** What a chart is drawn from: its groups, read as the reader. */
export function useGroups(widget: DrawnWidget) {
  const scope = useScope(widget.relation)
  return useRead(['widget', widget.id, 'groups', widget, scope], (s) =>
    readAggregate(s.db, aggregateOf(widget, scope), bound(widget, 500))
  )
}

/**
 * What the line behind a stat's number is drawn from: its first metric, by the periods it is
 * counted in, the earliest first. Null where the widget has no line.
 */
export function useTrend(widget: DrawnWidget) {
  const scope = useScope(widget.relation)
  return useRead(['widget', widget.id, 'trend', widget, scope], async (s) => {
    const asked = trendOf(widget, scope)
    if (!asked) return null
    const { groups, more } = await readAggregate(s.db, asked, TREND)
    return { groups: [...groups].reverse(), more }
  })
}

/** What a change is drawn from: one number since the period began, and one for the same stretch of the period before. */
export function useChange(widget: DrawnWidget) {
  const scope = useScope(widget.relation)
  return useRead(['widget', widget.id, 'change', widget, scope], (s) =>
    readChange(s.db, changeOf(widget, scope))
  )
}

/** What a histogram is drawn from: how many rows fall in each of the buckets its column is spread over. */
export function useBuckets(widget: DrawnWidget) {
  const scope = useScope(widget.relation)
  return useRead(['widget', widget.id, 'buckets', widget, scope], (s) =>
    readHistogram(s.db, histogramOf(widget, scope))
  )
}

/** The rows a widget is drawn from, with the names of the rows their keys point at. */
async function rowsOfRelation(
  signed: Signed,
  t: Table,
  columns: string[],
  asked: Asked,
  limit: number
) {
  const { rows } = await selectRows(signed.db, {
    ...rowQuery(t, asked, columns),
    limit,
    count: false,
  })
  const read = rows as Row[]
  return {
    rows: read.map((row, at) => ({ ...row, __row: at })) as Placed[],
    names: await namesFor(signed, t, read),
  }
}

/**
 * What a widget of rows is drawn from. Nothing is read until the relation's columns are:
 * what a widget shows is what its relation is.
 */
function useWidgetRows(
  widget: DrawnWidget,
  t: Table | undefined,
  ask: (
    widget: DrawnWidget,
    t: Table,
    scope: Filter | undefined
  ) => { columns: string[]; asked: Asked; limit: number }
) {
  const signed = useSession()
  const age = useAge()
  const scope = useScope(widget.relation)
  return useQuery({
    queryKey: [age, 'widget', widget.id, 'rows', widget, t, scope],
    enabled: !!t,
    queryFn: async () => {
      try {
        const { columns, asked, limit } = ask(widget, t!, scope)
        return await rowsOfRelation(signed, t!, columns, asked, limit)
      } catch (error) {
        refused(error)
        throw error
      }
    },
  })
}

/** The rows a table widget shows, in the order it asks for them. */
export const useRows = (widget: DrawnWidget, t: Table | undefined) =>
  useWidgetRows(widget, t, (one, table, scope) => {
    const { shown, asked, limit } = rowsOf(one, table, scope)
    // A row with a key has a page of its own, which the first cell of the row leads to: the
    // key is read for that, and is not shown among the columns the widget names.
    const key = shown.some((c) => c.name === 'id')
      ? []
      : table.columns.filter((c) => c.name === 'id' && c.column?.can_select).map((c) => c.name)
    return { columns: [...key, ...shown.map((c) => c.name)], asked, limit }
  })

/** The rows a scatter plot draws a point for. */
export const usePoints = (widget: DrawnWidget, t: Table | undefined) =>
  useWidgetRows(widget, t, pointsOf)

/** The rows a list of recent rows shows, newest first. */
export const useRecent = (widget: DrawnWidget, t: Table | undefined) =>
  useWidgetRows(widget, t, recentOf)

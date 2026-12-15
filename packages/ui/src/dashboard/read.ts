import { dashboardOf, dashboardsOf, readAggregate, selectRows } from '@platform/core'
import { useQuery } from '@tanstack/react-query'
import { useAge, useRead } from '../app/read.ts'
import { namesFor, rowQuery } from '../data/rows.ts'
import type { Row, Table } from '../data/table.ts'
import { refused, useSession } from '../session/session.ts'
import { aggregateOf, bound, type Placed, rowsOf, totalsOf, type Widget } from './model.ts'

/**
 * What the dashboards are read with, as the reader: the list of them, one of them with its
 * widgets, and what a widget is drawn from. A widget reads its own rows or totals, so that
 * one widget's refusal leaves the rest of the dashboard drawn.
 */

/** The dashboards the reader may see, without what they hold. */
export const useDashboards = () => useRead(['dashboards'], (s) => dashboardsOf(s.db))

/** One dashboard, with its widgets; null where the reader may not see it, or it is gone. */
export const useDashboard = (id: string) => useRead(['dashboard', id], (s) => dashboardOf(s.db, id))

/** What a widget that adds up to one number is drawn from: its totals, read as the reader. */
export function useTotals(widget: Widget) {
  return useRead(['widget', widget.id, 'totals', widget], (s) =>
    readAggregate(s.db, totalsOf(widget), bound(widget, 500))
  )
}

/** What a chart is drawn from: its groups, read as the reader. */
export function useGroups(widget: Widget) {
  return useRead(['widget', widget.id, 'groups', widget], (s) =>
    readAggregate(s.db, aggregateOf(widget), bound(widget, 500))
  )
}

/**
 * What a widget of rows is drawn from: its rows, and the names of the rows their keys point
 * at. Nothing is read until the relation's columns are: what a widget shows is what its
 * relation is.
 */
export function useRows(widget: Widget, t: Table | undefined) {
  const signed = useSession()
  const age = useAge()
  return useQuery({
    queryKey: [age, 'widget', widget.id, 'rows', widget, t],
    enabled: !!t,
    queryFn: async () => {
      try {
        const { shown, asked, limit } = rowsOf(widget, t!)
        // A row with a key has a page of its own, which the first cell of the row leads to:
        // the key is read for that, and is not shown among the columns the widget names.
        const key = shown.some((c) => c.name === 'id')
          ? []
          : t!.columns.filter((c) => c.name === 'id' && c.column?.can_select).map((c) => c.name)
        const { rows } = await selectRows(signed.db, {
          ...rowQuery(t!, asked, [...key, ...shown.map((c) => c.name)]),
          limit,
          count: false,
        })
        const read = rows as Row[]
        const placed = read.map((row, at) => ({ ...row, __row: at })) as Placed[]
        return { rows: placed, names: await namesFor(signed, t!, read) }
      } catch (error) {
        refused(error)
        throw error
      }
    },
  })
}

import { Card, Group, Stack, Title } from '@mantine/core'
import { type ToOptions, useNavigate } from '@tanstack/react-router'
import { type ReactNode, Suspense, lazy } from 'react'
import { cell } from '../data/cell.tsx'
import { Records } from '../data/Records.tsx'
import { useTable } from '../data/table.ts'
import { AnchorTo } from '../ui/links.tsx'
import { Empty, Loaded, Loading } from '../ui/Page.tsx'
import { Change, Kpis, Progress, Ratio, Stat } from './figures.tsx'
import {
  type Drawn,
  type DrawnWidget,
  isChart,
  ofRelation,
  type Placed,
  rowsOf,
  type Widget,
} from './model.ts'
import { Note } from './note.tsx'
import { useRows } from './read.ts'
import { Heatmap, Pivot, Recent } from './tables.tsx'

/**
 * A chart is drawn by Recharts, which is fetched when a chart is first drawn and not with
 * the pages that have none: a reader who never opens a dashboard does not wait for it.
 */
const charts = {
  grouped: lazy(() => import('./Chart.tsx').then((one) => ({ default: one.Chart }))),
  histogram: lazy(() => import('./Chart.tsx').then((one) => ({ default: one.Histogram }))),
  plot: lazy(() => import('./Chart.tsx').then((one) => ({ default: one.Plot }))),
}

/**
 * The widgets of a dashboard, each in a card of its own: what it is called, and what it
 * shows. A widget the interface cannot read, or does not draw, says so where it stands, so
 * that the rest of the dashboard is still read.
 */
export function WidgetCard({ drawn, actions }: { drawn: Drawn; actions?: ReactNode }) {
  return (
    <Card component="section" aria-label={drawn.name} withBorder padding="md" radius="md" h="100%">
      <Stack gap="sm">
        <Group justify="space-between" align="flex-start" wrap="nowrap" gap="xs">
          <Title order={2} size="h4">
            {drawn.name}
          </Title>
          {actions}
        </Group>
        {drawn.widget ? (
          <Contents widget={drawn.widget} />
        ) : (
          <Empty>This widget could not be read.</Empty>
        )}
      </Stack>
    </Card>
  )
}

/** What a widget shows, by the kind that draws it. */
function Contents({ widget }: { widget: Widget }) {
  if (widget.kind === 'text') return <Note widget={widget} />
  if (!ofRelation(widget)) return <Empty>This widget names no relation.</Empty>
  switch (widget.kind) {
    case 'stat':
      return <Stat widget={widget} />
    case 'kpis':
      return <Kpis widget={widget} />
    case 'progress':
      return <Progress widget={widget} />
    case 'change':
      return <Change widget={widget} />
    case 'ratio':
      return <Ratio widget={widget} />
    case 'table':
      return <Rows widget={widget} />
    case 'list':
      return <Recent widget={widget} />
    case 'heatmap':
      return <Heatmap widget={widget} />
    case 'pivot':
      return <Pivot widget={widget} />
    default:
      break
  }
  if (!isChart(widget.kind))
    return <Empty>This interface does not draw a {widget.kind} widget.</Empty>
  const Chart =
    widget.kind === 'histogram'
      ? charts.histogram
      : widget.kind === 'scatter'
        ? charts.plot
        : charts.grouped
  return (
    <Suspense fallback={<Loading />}>
      <Chart widget={widget} />
    </Suspense>
  )
}

/**
 * The rows a widget shows, in the grid every list is drawn in: searched, filtered, sorted
 * and grouped where they are, as the rows of a table are by PostgreSQL. The reader's own
 * arrangement of the columns is kept with their settings, under the relation the widget is
 * of, so that every widget of one relation is arranged alike and a person keeps few
 * arrangements. It changes nothing of the dashboard itself.
 */
function Rows({ widget }: { widget: DrawnWidget }) {
  const navigate = useNavigate()
  const t = useTable(widget.relation.schema, widget.relation.table)
  const read = useRows(widget, t.data)
  const { schema, table } = widget.relation
  // A row with a key has a page of its own; a row of a view that has none has no page to open.
  const open = (row: Placed): ToOptions | null =>
    row.id === undefined || row.id === null
      ? null
      : { to: '/data/$schema/$table/$id', params: { schema, table, id: String(row.id) } }
  return (
    <Loaded query={t}>
      {(relation) => (
        <Loaded query={read}>
          {({ rows, names }) => (
            <Records<Placed>
              label={widget.name}
              columns={rowsOf(widget, relation).shown.map((c) => ({
                key: c.name,
                title: c.label,
                render: (row) => cell(c, row[c.name], row, names),
              }))}
              rows={rows}
              rowKey={(row) => String(row.__row)}
              first={(row, content) => {
                const to = open(row)
                return to ? (
                  <AnchorTo {...to} size="sm">
                    {content}
                  </AnchorTo>
                ) : (
                  content
                )
              }}
              onOpen={(row) => {
                const to = open(row)
                if (to) void navigate(to)
              }}
              remember={`${schema}.${table}`}
              nothing="—"
              empty="No rows answer this widget"
            />
          )}
        </Loaded>
      )}
    </Loaded>
  )
}

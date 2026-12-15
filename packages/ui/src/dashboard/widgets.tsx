import { Box, Card, Group, Stack, Text, Title } from '@mantine/core'
import { metricName } from '@platform/core'
import { type ToOptions, useNavigate } from '@tanstack/react-router'
import { type ReactNode, Suspense, lazy } from 'react'
import { nameOf } from '../app/names.ts'
import { cell } from '../data/cell.tsx'
import { Records } from '../data/Records.tsx'
import { useTable } from '../data/table.ts'
import { useSession } from '../session/session.ts'
import { AnchorTo } from '../ui/links.tsx'
import { Empty, Loaded, Loading } from '../ui/Page.tsx'
import { grouped } from '../ui/words.ts'
import { type Drawn, isChart, metricLabel, type Placed, rowsOf, type Widget } from './model.ts'
import { useRows, useTotals } from './read.ts'

/**
 * A chart is drawn by Recharts, which is fetched when a chart is first drawn and not with
 * the pages that have none: a reader who never opens a dashboard does not wait for it.
 */
const Chart = lazy(() => import('./Chart.tsx').then((one) => ({ default: one.Chart })))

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
  if (widget.kind === 'stat') return <Stat widget={widget} />
  if (widget.kind === 'table') return <Rows widget={widget} />
  if (isChart(widget.kind))
    return (
      <Suspense fallback={<Loading />}>
        <Chart widget={widget} />
      </Suspense>
    )
  return <Empty>This interface does not draw a {widget.kind} widget.</Empty>
}

/** A number, or several: what each of the widget's metrics comes to. */
function Stat({ widget }: { widget: Widget }) {
  const { presentations } = useSession()
  const totals = useTotals(widget)
  const metrics = widget.metrics ?? []
  if (!metrics.length) return <Empty>This widget adds up nothing.</Empty>
  const column = (name: string) =>
    nameOf(presentations, widget.relation.schema, widget.relation.table, name)
  return (
    <Loaded query={totals}>
      {({ groups }) => (
        <Group gap="xl" align="flex-start">
          {metrics.map((metric) => {
            const value = groups[0]?.[metricName(metric)]
            return (
              <Box component="dl" key={metricName(metric)} m={0}>
                <Text component="dt" size="xs" c="dimmed">
                  {metricLabel(metric, column)}
                </Text>
                <Text component="dd" size="xl" fw={700} m={0}>
                  {value === null || value === undefined ? '—' : grouped(value)}
                </Text>
              </Box>
            )
          })}
        </Group>
      )}
    </Loaded>
  )
}

/**
 * The rows a widget shows, in the grid every list is drawn in: searched, filtered, sorted
 * and grouped where they are, as the rows of a table are by PostgreSQL. The reader's own
 * arrangement of the columns is kept with their settings, under the relation the widget is
 * of, so that every widget of one relation is arranged alike and a person keeps few
 * arrangements. It changes nothing of the dashboard itself.
 */
function Rows({ widget }: { widget: Widget }) {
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

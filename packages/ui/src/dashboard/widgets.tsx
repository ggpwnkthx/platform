import {
  ActionIcon,
  Box,
  Card,
  Checkbox,
  Divider,
  Group,
  Popover,
  Stack,
  Text,
} from '@mantine/core'
import { type ToOptions, useNavigate } from '@tanstack/react-router'
import { Maximize2, MoreHorizontal, RotateCcw } from 'lucide-react'
import { type ReactNode, Suspense, lazy, useState } from 'react'
import { cell } from '../data/cell.tsx'
import { Records } from '../data/Records.tsx'
import { useTable } from '../data/table.ts'
import { ToolButton } from '../ui/controls.tsx'
import { useEscapePopover } from '../ui/layers.ts'
import { AnchorTo } from '../ui/links.tsx'
import { WidgetName } from '../ui/dashboard/name.tsx'
import { Fullscreen } from '../ui/Overlay.tsx'
import { Empty, Loaded, Loading } from '../ui/Page.tsx'
import { Change, Kpis, Progress, Ratio, Stat } from './figures.tsx'
import { isChart } from './kinds.ts'
import {
  type Drawn,
  type DrawnWidget,
  ofRelation,
  type Options,
  type Placed,
  rowsOf,
  type Widget,
} from './model.ts'
import { Note } from './note.tsx'
import { type Look, lookWords, looks, useLook } from './options.ts'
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
 * The widgets of a dashboard, each in a card of its own: what it is called, what it shows,
 * and what may be done with it. A widget the interface cannot read, or does not draw, says
 * so where it stands, so that the rest of the dashboard is still read.
 *
 * `dashboard` is the dashboard the widget stands on, where a reader's own choices of how it
 * is drawn are kept. `change` is given in the builder, where a choice is the widget's own
 * and is saved with the dashboard; `editing` is what the builder adds to the card's panel,
 * and `rename` changes what the widget is called where it stands. `handle` and `edge` are
 * what the builder arranges the widget by.
 */
export function WidgetCard({
  drawn,
  dashboard = null,
  ready = true,
  change,
  editing,
  rename,
  handle,
  edge,
}: {
  drawn: Drawn
  dashboard?: string | null
  /** Whether it may draw what it shows yet, or is waiting for its turn. */
  ready?: boolean
  change?: (options: Options | undefined) => void
  editing?: ReactNode
  /** Changes what the widget is called; where it is not given the name is only read. */
  rename?: (name: string) => void
  /** What the widget is dragged by, where the board is arranged by hand. */
  handle?: ReactNode
  /** What the widget is made wider or narrower by. */
  edge?: ReactNode
}) {
  const widget = drawn.widget
  const [full, setFull] = useState(false)
  const [opened, setOpened] = useState(false)
  useEscapePopover(opened, () => setOpened(false))
  const { look, own, choose, reset } = useLook(
    dashboard,
    widget ?? { id: '', name: '', kind: '' },
    change
  )
  return (
    <Card
      component="section"
      aria-label={drawn.name}
      withBorder
      padding="md"
      radius="md"
      h="100%"
      pos="relative"
    >
      <Stack gap="sm" h="100%">
        <Group justify="space-between" align="flex-start" wrap="nowrap" gap="xs">
          <Group gap="xs" wrap="nowrap" flex={1} miw={0}>
            {handle}
            <WidgetName name={drawn.name} rename={rename} />
          </Group>
          <Popover
            opened={opened}
            onChange={setOpened}
            withinPortal
            position="bottom-end"
            shadow="md"
            width={240}
          >
            <Popover.Target>
              <ActionIcon
                size="sm"
                aria-label={`What to do with ${drawn.name}`}
                onClick={() => setOpened((was) => !was)}
              >
                <MoreHorizontal size={14} />
              </ActionIcon>
            </Popover.Target>
            <Popover.Dropdown>
              <Stack gap="xs">
                {/* What is done with the widget is done, and the panel closes. */}
                <Box onClick={() => setOpened(false)}>
                  <Stack gap="xs">
                    <ToolButton
                      variant="subtle"
                      justify="flex-start"
                      leftSection={<Maximize2 size={14} />}
                      onClick={() => setFull(true)}
                    >
                      Full screen
                    </ToolButton>
                    {editing}
                  </Stack>
                </Box>
                {widget && isChart(widget.kind) && (
                  <>
                    <Divider />
                    <Text size="xs" c="dimmed">
                      How it is drawn
                    </Text>
                    {looks.map((key) => (
                      <Checkbox
                        key={key}
                        label={lookWords[key]}
                        checked={look[key]}
                        onChange={(event) => choose({ [key]: event.currentTarget.checked })}
                      />
                    ))}
                    <ToolButton
                      variant="subtle"
                      justify="flex-start"
                      leftSection={<RotateCcw size={14} />}
                      disabled={!own}
                      onClick={reset}
                    >
                      As the dashboard has it
                    </ToolButton>
                  </>
                )}
              </Stack>
            </Popover.Dropdown>
          </Popover>
        </Group>
        {!widget ? (
          <Empty>This widget could not be read.</Empty>
        ) : !ready ? (
          <Loading />
        ) : (
          <Contents widget={widget} look={look} />
        )}
      </Stack>
      {edge && (
        <Box pos="absolute" right={2} top="calc(50% - 0.875rem)">
          {edge}
        </Box>
      )}
      {full && widget && (
        <Fullscreen title={drawn.name} onClose={() => setFull(false)}>
          <Box h="calc(100dvh - 5rem)">
            <Contents widget={widget} look={look} fill />
          </Box>
        </Fullscreen>
      )}
    </Card>
  )
}

/** What a widget shows, by the kind that draws it. */
function Contents({ widget, look, fill = false }: { widget: Widget; look: Look; fill?: boolean }) {
  if (widget.kind === 'text') return <Note widget={widget} />
  if (!ofRelation(widget)) return <Empty>This widget names no relation.</Empty>
  // A widget that is being made may name half of a relation: there is nothing to read yet.
  if (!widget.relation.schema || !widget.relation.table)
    return <Empty>Choose the relation this widget is drawn from.</Empty>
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
      <Chart widget={widget} look={look} fill={fill} />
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

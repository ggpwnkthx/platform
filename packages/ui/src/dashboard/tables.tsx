import { Box, Group, List, Table, Text } from '@mantine/core'
import { metricName } from '@platform/core'
import type { ToOptions } from '@tanstack/react-router'
import { nameOf } from '../app/names.ts'
import { cell } from '../data/cell.tsx'
import { useTable } from '../data/table.ts'
import { useSession } from '../session/session.ts'
import { momentOf } from '../session/settings.ts'
import { AnchorTo } from '../ui/links.tsx'
import { Empty, Loaded } from '../ui/Page.tsx'
import { grouped, wordsOf } from '../ui/words.ts'
import { type DrawnWidget, metricLabel, type Placed } from './model.ts'
import { useGroups, useRecent } from './read.ts'

/**
 * The widgets that are a table of what was added up, or a list of rows: a heatmap, a pivot
 * table, and the newest rows of a relation. Each says in words what it shows, and a row of
 * a list leads to the page of the row where it has one.
 */

/** What a column of the widget's relation is called to the reader. */
function useColumn(widget: DrawnWidget) {
  const { presentations } = useSession()
  return (name: string) =>
    nameOf(presentations, widget.relation.schema, widget.relation.table, name)
}

/** A number as a value, or nothing where it is not one. */
const value = (held: unknown): number | null => {
  if (held === null || held === undefined || held === '') return null
  const number = Number(held)
  return Number.isFinite(number) ? number : null
}

/** What a number is shown as: nothing where there is none. */
const shown = (held: unknown) => (held === null || held === undefined ? '' : grouped(held))

/** How many places after the point a value is written with. */
const places = (held: unknown): number => {
  const text = wordsOf(held)
  return /^-?\d+(?:\.(\d+))?$/.test(text) ? (text.split('.')[1]?.length ?? 0) : 0
}

/**
 * The groups of a widget as a table holds them: a row for each category, a cell for each of
 * its series, and what PostgreSQL answered for it — as it answered it, so that a sum of an
 * exact number keeps the places it was written with. A group is found by its category and
 * its series: a text cannot hold a NUL, so the two are told apart by one.
 */
function matrixOf(widget: DrawnWidget, groups: readonly Record<string, unknown>[]) {
  const metric = widget.metrics![0]!
  const name = metricName(metric)
  const held = new Map(
    groups.map((one) => [`${String(one.category)}\u0000${String(one.series)}`, one[name]])
  )
  const series = [...new Set(groups.map((one) => String(one.series)))]
  const categories = [...new Set(groups.map((one) => String(one.category)))]
  return {
    series,
    rows: categories.map((category) => ({
      category,
      cells: series.map((one) => held.get(`${category}\u0000${one}`) ?? null),
    })),
  }
}

/** How many shades a heatmap draws its values in. */
const SHADES = 5

/**
 * The shade of a cell: a tint of the accent the page fills with, kept light enough in each
 * scheme for the number in the cell to be read on it.
 */
const tint = (shade: number) =>
  `color-mix(in srgb, var(--mantine-primary-color-filled) ${shade * 10}%, transparent)`

/** What the first groups of a table are, where there are more of them. */
const more = (read: unknown[]) => (
  <Text size="xs" c="dimmed" role="status">
    These are the first {read.length} groups, and there are more. Narrow the filter to reach the
    others.
  </Text>
)

/**
 * A heatmap: each group of a category as a row and each of its series as a column, the
 * shade of a cell saying how much of the most it holds, and the cell saying what that is.
 */
export function Heatmap({ widget }: { widget: DrawnWidget }) {
  const column = useColumn(widget)
  const groups = useGroups(widget)
  const metric = widget.metrics?.[0]
  if (!metric) return <Empty>This widget adds up nothing.</Empty>
  return (
    <Loaded query={groups}>
      {({ groups: read, more: beyond }) => {
        if (!read.length) return <Empty>No rows answer this widget.</Empty>
        const { series, rows } = matrixOf(widget, read)
        const most = Math.max(0, ...rows.flatMap((row) => row.cells.map((one) => value(one) ?? 0)))
        const shade = (held: unknown) => {
          const one = value(held)
          return one === null || most <= 0 ? 0 : Math.max(1, Math.ceil((one / most) * SHADES))
        }
        const by = column(widget.category?.column ?? '')
        const split = column(widget.series?.column ?? '')
        return (
          <>
            <Table.ScrollContainer minWidth={160 + series.length * 96} type="native">
              <Table aria-label={`${metricLabel(metric, column)} by ${by} and ${split}`}>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th ta="left">{by}</Table.Th>
                    {series.map((one) => (
                      <Table.Th key={one} ta="right">
                        {one}
                      </Table.Th>
                    ))}
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {rows.map((row, at) => (
                    <Table.Tr key={`${at}:${row.category}`}>
                      <Table.Th ta="left" scope="row">
                        {row.category}
                      </Table.Th>
                      {row.cells.map((held, n) => {
                        const shadeOf = shade(held)
                        return (
                          <Table.Td
                            key={`${n}:${series[n]}`}
                            ta="right"
                            bg={shadeOf ? tint(shadeOf) : undefined}
                          >
                            {shown(held)}
                          </Table.Td>
                        )
                      })}
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
            <Group gap={4} mt="xs" aria-hidden="true">
              <Text size="xs" c="dimmed">
                Less
              </Text>
              {Array.from({ length: SHADES }, (_, at) => (
                <Box key={at} w={16} h={12} bg={tint(at + 1)} />
              ))}
              <Text size="xs" c="dimmed">
                More
              </Text>
            </Group>
            {beyond && more(read)}
          </>
        )
      }}
    </Loaded>
  )
}

/**
 * A pivot table: each group of a category as a row and each of its series as a column, with
 * the whole of each row and column where what is added up may be added up — a count or a
 * sum. An average is not a sum of averages, so a table of one has no totals.
 */
export function Pivot({ widget }: { widget: DrawnWidget }) {
  const column = useColumn(widget)
  const groups = useGroups(widget)
  const metric = widget.metrics?.[0]
  if (!metric) return <Empty>This widget adds up nothing.</Empty>
  const additive = metric.aggregate === 'count' || metric.aggregate === 'sum'
  return (
    <Loaded query={groups}>
      {({ groups: read, more: beyond }) => {
        if (!read.length) return <Empty>No rows answer this widget.</Empty>
        const { series, rows } = matrixOf(widget, read)
        const sum = (held: unknown[]) =>
          held.reduce<number>((all, one) => all + (value(one) ?? 0), 0)
        const across = (row: { cells: unknown[] }) => sum(row.cells)
        const down = (at: number) => sum(rows.map((row) => row.cells[at]))
        const whole = sum(rows.flatMap((row) => row.cells))
        // A total is written with as many places as the values it is added up from.
        const written = Math.min(6, Math.max(0, ...rows.flatMap((row) => row.cells.map(places))))
        const tidy = (total: number) => grouped(total.toFixed(written))
        const by = column(widget.category?.column ?? '')
        const split = column(widget.series?.column ?? '')
        return (
          <>
            <Table.ScrollContainer minWidth={160 + (series.length + 1) * 96} type="native">
              <Table aria-label={`${metricLabel(metric, column)} by ${by} and ${split}`}>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th ta="left">{by}</Table.Th>
                    {series.map((one) => (
                      <Table.Th key={one} ta="right">
                        {one}
                      </Table.Th>
                    ))}
                    {additive && (
                      <Table.Th ta="right" fw={600}>
                        Total
                      </Table.Th>
                    )}
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {rows.map((row, at) => (
                    <Table.Tr key={`${at}:${row.category}`}>
                      <Table.Th ta="left" scope="row">
                        {row.category}
                      </Table.Th>
                      {row.cells.map((held, n) => (
                        <Table.Td key={`${n}:${series[n]}`} ta="right">
                          {shown(held) || '—'}
                        </Table.Td>
                      ))}
                      {additive && (
                        <Table.Td ta="right" fw={600}>
                          {tidy(across(row))}
                        </Table.Td>
                      )}
                    </Table.Tr>
                  ))}
                </Table.Tbody>
                {additive && (
                  <Table.Tfoot>
                    <Table.Tr>
                      <Table.Th ta="left" scope="row" fw={600}>
                        Total
                      </Table.Th>
                      {series.map((one, n) => (
                        <Table.Td key={one} ta="right" fw={600}>
                          {tidy(down(n))}
                        </Table.Td>
                      ))}
                      <Table.Td ta="right" fw={600}>
                        {tidy(whole)}
                      </Table.Td>
                    </Table.Tr>
                  </Table.Tfoot>
                )}
              </Table>
            </Table.ScrollContainer>
            {beyond && more(read)}
          </>
        )
      }}
    </Loaded>
  )
}

/** How long a span is, as `Intl.RelativeTimeFormat` counts it. */
const spans: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 24 * 3_600_000],
  ['month', 30 * 24 * 3_600_000],
  ['week', 7 * 24 * 3_600_000],
  ['day', 24 * 3_600_000],
  ['hour', 3_600_000],
  ['minute', 60_000],
]

/** How long ago a moment was, in words; what it is, where it is not one. */
export function ago(held: unknown, now = Date.now()): string {
  const moment = held instanceof Date ? held : new Date(String(held ?? ''))
  if (held === null || held === undefined || held === '' || Number.isNaN(moment.getTime()))
    return wordsOf(held)
  const since = moment.getTime() - now
  const [unit, size] = spans.find(([, length]) => Math.abs(since) >= length) ?? ['second', 1000]
  return new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(
    Math.round(since / size),
    unit
  )
}

/**
 * The newest rows of a relation, one line each: what the row is called, which leads to its
 * own page where it has one, and how long ago it belongs.
 */
export function Recent({ widget }: { widget: DrawnWidget }) {
  const t = useTable(widget.relation.schema, widget.relation.table)
  const read = useRecent(widget, t.data)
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
          {({ rows, names }) => {
            if (!rows.length) return <Empty>No rows answer this widget.</Empty>
            const named = relation.columns.find((c) => c.name === widget.label?.column)
            return (
              <List spacing={0} listStyleType="none">
                {rows.map((row) => {
                  const to = open(row)
                  const content = named
                    ? cell(named, row[named.name], row, names)
                    : wordsOf(row[widget.label?.column ?? ''])
                  const at = row[widget.at?.column ?? '']
                  return (
                    <List.Item key={String(row.__row)}>
                      <Group
                        justify="space-between"
                        align="baseline"
                        wrap="nowrap"
                        gap="sm"
                        py="xs"
                      >
                        {to ? (
                          <AnchorTo {...to} size="sm">
                            {content}
                          </AnchorTo>
                        ) : (
                          <Text size="sm">{content}</Text>
                        )}
                        <Text component="time" title={momentOf(at)} size="xs" c="dimmed">
                          {ago(at)}
                        </Text>
                      </Group>
                    </List.Item>
                  )
                })}
              </List>
            )
          }}
        </Loaded>
      )}
    </Loaded>
  )
}

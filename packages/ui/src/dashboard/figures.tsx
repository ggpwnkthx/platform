import {
  Box,
  Group,
  Progress as Track,
  Stack,
  Text,
  useComputedColorScheme,
  useMantineTheme,
} from '@mantine/core'
import { metricName } from '@platform/core'
import type { ReactNode } from 'react'
import { nameOf } from '../app/names.ts'
import { useSession } from '../session/session.ts'
import { EDGE, Sparkline, TALL, WIDE } from '../ui/dashboard/parts.tsx'
import { Empty, Loaded } from '../ui/Page.tsx'
import { grouped } from '../ui/words.ts'
import { type DrawnWidget, metricLabel, metricWords } from './model.ts'
import { useChange, useEach, useTotals, useTrend } from './read.ts'

/**
 * The widgets that are one number, or several: what a metric comes to, how near a target it
 * is, how it stands against the period before, and what share of another number it is. Each
 * is read as the reader, and says in words what it shows.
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
const shown = (held: unknown) => (held === null || held === undefined ? '—' : grouped(held))

/** A share as it is read: a tenth of a percent where it is a small one, whole percents otherwise. */
const percent = (share: number) =>
  `${share.toLocaleString('en-US', { maximumFractionDigits: share < 10 ? 1 : 0 })}%`

/** The box a number stands in, with its name above it. */
function Figure({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Box component="dl" m={0}>
      <Text component="dt" size="xs" c="dimmed">
        {label}
      </Text>
      <Text component="dd" size="xl" fw={700} m={0}>
        {children}
      </Text>
    </Box>
  )
}

/** A number, or several: what each of the widget's metrics comes to, and the line behind the first of them. */
export function Stat({ widget }: { widget: DrawnWidget }) {
  const column = useColumn(widget)
  const totals = useTotals(widget)
  const metrics = widget.metrics ?? []
  if (!metrics.length) return <Empty>This widget adds up nothing.</Empty>
  return (
    <Loaded query={totals}>
      {({ groups }) => (
        <Stack gap="sm">
          <Group gap="xl" align="flex-start">
            {metrics.map((metric) => (
              <Figure key={metricName(metric)} label={metricLabel(metric, column)}>
                {shown(groups[0]?.[metricName(metric)])}
              </Figure>
            ))}
          </Group>
          {widget.trend && <Line widget={widget} />}
        </Stack>
      )}
    </Loaded>
  )
}

/**
 * The line behind a stat's number: its first metric by the periods it is counted in, the
 * earliest at the left. A period with nothing in it breaks the line — nothing is not a zero
 * it passes through — and a line of fewer than two points is not drawn.
 */
function Line({ widget }: { widget: DrawnWidget }) {
  const column = useColumn(widget)
  const theme = useMantineTheme()
  const dark = useComputedColorScheme('light') === 'dark'
  const read = useTrend(widget)
  const metric = widget.metrics?.[0]
  if (!metric) return null
  return (
    <Loaded query={read}>
      {(trend) => {
        if (!trend) return null
        const values = trend.groups.map((one) => value(one[metricName(metric)]))
        const held = values.filter((one): one is number => one !== null)
        if (held.length < 2) return null
        const low = Math.min(...held)
        const high = Math.max(...held)
        const span = high - low || 1
        const x = (at: number) => EDGE + (at / (values.length - 1)) * (WIDE - EDGE * 2)
        const y = (one: number) => TALL - EDGE - ((one - low) / span) * (TALL - EDGE * 2)
        const runs: string[] = []
        let joined = false
        values.forEach((one, at) => {
          if (one === null) {
            joined = false
            return
          }
          runs.push(`${joined ? 'L' : 'M'}${x(at).toFixed(1)} ${y(one).toFixed(1)}`)
          joined = true
        })
        const said = `${metricLabel(metric, column)} by ${widget.trend?.period}, the last ${held.length}: from ${grouped(held[0])} to ${grouped(held[held.length - 1])}.`
        return (
          <Sparkline label={said} d={runs.join(' ')} colour={theme.colors.blue[dark ? 4 : 6]} />
        )
      }}
    </Loaded>
  )
}

/** Several numbers side by side, each of the rows it is narrowed to. */
export function Kpis({ widget }: { widget: DrawnWidget }) {
  const column = useColumn(widget)
  const read = useEach(widget)
  const metrics = widget.metrics ?? []
  if (!metrics.length) return <Empty>This widget adds up nothing.</Empty>
  return (
    <Loaded query={read}>
      {(answers) => (
        <Group grow align="flex-start" gap="md">
          {metrics.map((metric, at) => (
            <Figure key={`${at}:${metricName(metric)}`} label={metricWords(metric, column)}>
              {shown(answers[at]?.groups[0]?.[metricName(metric)])}
            </Figure>
          ))}
        </Group>
      )}
    </Loaded>
  )
}

/** How near a target a number is: the number, and how much of the track to it is filled. */
export function Progress({ widget }: { widget: DrawnWidget }) {
  const column = useColumn(widget)
  const totals = useTotals(widget)
  const metric = widget.metrics?.[0]
  if (!metric) return <Empty>This widget adds up nothing.</Empty>
  const target = widget.target ?? 0
  const label = metricLabel(metric, column)
  return (
    <Loaded query={totals}>
      {({ groups }) => {
        const held = groups[0]?.[metricName(metric)]
        const number = value(held)
        const share = number === null || target <= 0 ? null : (number / target) * 100
        const filled = Math.max(0, Math.min(100, share ?? 0))
        return (
          <Stack gap="xs">
            <Figure label={label}>{shown(held)}</Figure>
            <Track
              value={Math.round(filled)}
              aria-label={`${label}, against a target of ${grouped(target)}`}
              size="md"
              radius="xl"
            />
            <Text size="xs" c="dimmed">
              {share === null
                ? `Nothing to show against ${grouped(target)} yet.`
                : `${percent(share)} of ${grouped(target)}`}
            </Text>
          </Stack>
        )
      }}
    </Loaded>
  )
}

/** What a change against the period before says, in words. */
function changeWords(
  now: number | null,
  was: number | null,
  period: string,
  difference: number | null
): string {
  if (now === null && was === null) return `Nothing in this ${period} or the ${period} before.`
  if (now === 0 && was === 0) return `Nothing in this ${period} or the ${period} before.`
  if (was === null || was === 0) return `Nothing in the ${period} before to compare it with.`
  if (now === null) return `Nothing in this ${period}.`
  if (difference === null || Math.abs(difference) < 0.05)
    return `No change against the ${period} before.`
  const more = difference > 0
  return `${more ? '▲' : '▼'} ${percent(Math.abs(difference))} ${more ? 'more' : 'less'} than the ${period} before.`
}

/** What a metric comes to in this period, against what it came to over the same stretch of the one before. */
export function Change({ widget }: { widget: DrawnWidget }) {
  const column = useColumn(widget)
  const read = useChange(widget)
  const metric = widget.metrics?.[0]
  if (!metric) return <Empty>This widget adds up nothing.</Empty>
  const period = widget.period ?? 'month'
  return (
    <Loaded query={read}>
      {({ current, previous }) => {
        const now = value(current)
        const was = value(previous)
        const difference =
          now === null || was === null || was === 0 ? null : ((now - was) / was) * 100
        const same = difference === null || Math.abs(difference) < 0.05
        // A change is good where it goes the way the widget says is better.
        const good = same || difference > 0 === (widget.better !== 'down')
        return (
          <Stack gap={4}>
            <Figure label={`${metricLabel(metric, column)}, this ${period}`}>
              {shown(current)}
            </Figure>
            <Text size="sm" c={same ? 'dimmed' : good ? 'teal' : 'red'}>
              {changeWords(now, was, period, difference)}
            </Text>
            {was !== null && was !== 0 && (
              <Text size="xs" c="dimmed">
                The {period} before came to {grouped(previous)}.
              </Text>
            )}
          </Stack>
        )
      }}
    </Loaded>
  )
}

/** One number as a share of another: the first, of the rows the second is of. */
export function Ratio({ widget }: { widget: DrawnWidget }) {
  const column = useColumn(widget)
  const read = useEach(widget)
  const [top, bottom] = widget.metrics ?? []
  if (!top || !bottom) return <Empty>This widget adds up nothing.</Empty>
  return (
    <Loaded query={read}>
      {(answers) => {
        const held = answers[0]?.groups[0]?.[metricName(top)]
        const whole = answers[1]?.groups[0]?.[metricName(bottom)]
        const part = value(held)
        const all = value(whole)
        const share = part === null || all === null || all === 0 ? null : (part / all) * 100
        return (
          <Stack gap={4}>
            <Figure
              label={`${metricWords(top, column)}, as a share of ${metricWords(bottom, column)}`}
            >
              {share === null ? '—' : percent(share)}
            </Figure>
            <Text size="xs" c="dimmed">
              {share === null
                ? 'Nothing to compare it with.'
                : `${grouped(held)} of ${grouped(whole)}`}
            </Text>
          </Stack>
        )
      }}
    </Loaded>
  )
}

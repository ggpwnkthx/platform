import { Box, Text, useComputedColorScheme, useMantineTheme } from '@mantine/core'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { nameOf } from '../app/names.ts'
import { useSession } from '../session/session.ts'
import { Empty, Loaded } from '../ui/Page.tsx'
import { grouped } from '../ui/words.ts'
import { type ChartData, chartData } from './chartData.ts'
import { metricLabel, type Widget } from './model.ts'
import { useGroups } from './read.ts'

/**
 * The colours a chart draws its series in, in the order they are drawn: the theme's own, so
 * that a site's are the chart's. Past the last of them the colours come round again.
 */
const hues = ['blue', 'teal', 'grape', 'orange', 'cyan', 'pink', 'lime', 'gray'] as const

/** How tall a chart is drawn, whatever the card it stands in. */
const HEIGHT = 280

/** What each kind of chart is called, in the words that stand for it. */
const named: Record<string, string> = {
  bar: 'Bar chart',
  line: 'Line chart',
  area: 'Area chart',
  pie: 'Pie chart',
}

/** Nothing a chart draws is animated: what is read is what was drawn. */
const still = { isAnimationActive: false }
const margin = { top: 8, right: 8, bottom: 8, left: 8 }

/**
 * Recharts' own keyboard layer, which makes the drawing itself focusable, is left off: a
 * chart is one picture that says what it shows, and the reader who cannot see it is told
 * of it in words.
 */
const picture = { accessibilityLayer: false }

/**
 * The colours of one chart, as the theme holds them. A mark is an attribute of the drawing
 * and takes a colour, not a variable: a filled mark reads at shade 6 on the light ground and
 * at shade 4 on the dark one, and the lines it stands on and the words of its axes are the
 * theme's own greys.
 */
interface Look {
  colour: (at: number) => string
  line: string
  words: string
}

/**
 * A chart: what its groups come to, drawn by Recharts as the kind of chart the widget says
 * — a bar, a line or an area for each category and each of its series, or a pie of one
 * metric. The drawing is one picture to those who do not see it, and says in words what it
 * shows.
 */
export function Chart({ widget }: { widget: Widget }) {
  const { presentations } = useSession()
  const theme = useMantineTheme()
  const dark = useComputedColorScheme('light') === 'dark'
  const groups = useGroups(widget)
  const column = (name: string) =>
    nameOf(presentations, widget.relation.schema, widget.relation.table, name)
  const look: Look = {
    colour: (at) => theme.colors[hues[at % hues.length]!]![dark ? 4 : 6]!,
    line: (dark ? theme.colors.dark[4] : theme.colors.gray[3])!,
    words: (dark ? theme.colors.gray[6] : theme.colors.gray[7])!,
  }
  return (
    <Loaded query={groups}>
      {({ groups: read, more }) => {
        if (read.length === 0) return <Empty>No rows answer this widget.</Empty>
        const data = chartData(widget, read, column)
        return (
          <>
            <Box role="img" aria-label={words(widget, data, column)}>
              {/* The drawing is the picture: its marks, its legend and its tooltip are not read. */}
              <Box aria-hidden h={HEIGHT}>
                <ResponsiveContainer width="100%" height="100%">
                  {drawn(widget, data, look)}
                </ResponsiveContainer>
              </Box>
            </Box>
            {more && (
              <Text size="xs" c="dimmed" role="status">
                These are the first {read.length} groups, and there are more. Narrow the filter to
                reach the others.
              </Text>
            )}
          </>
        )
      }}
    </Loaded>
  )
}

/** The chart itself, as the kind of chart says. */
function drawn(widget: Widget, data: ChartData, look: Look) {
  const tip = <Tooltip formatter={(value) => grouped(value)} {...still} />
  const legend = <Legend />
  if (widget.kind === 'pie') {
    return (
      <PieChart {...picture}>
        <Pie data={data.rows} dataKey="value" nameKey="category" outerRadius="80%" {...still}>
          {data.rows.map((row, at) => (
            <Cell key={`${at}:${row.category}`} fill={look.colour(at)} />
          ))}
        </Pie>
        {tip}
        {legend}
      </PieChart>
    )
  }
  const series = data.series.map((one, at) => {
    if (widget.kind === 'line')
      return (
        <Line
          key={one.key}
          dataKey={one.key}
          name={one.label}
          type="monotone"
          stroke={look.colour(at)}
          dot={false}
          {...still}
        />
      )
    if (widget.kind === 'area')
      return (
        <Area
          key={one.key}
          dataKey={one.key}
          name={one.label}
          type="monotone"
          stroke={look.colour(at)}
          fill={look.colour(at)}
          fillOpacity={0.2}
          {...still}
        />
      )
    return (
      <Bar key={one.key} dataKey={one.key} name={one.label} fill={look.colour(at)} {...still} />
    )
  })
  // The words of the axes, and the lines they stand on.
  const axis = { tick: { fontSize: 12, fill: look.words }, stroke: look.line }
  const frame = (
    <>
      <CartesianGrid stroke={look.line} vertical={false} />
      <XAxis dataKey="category" {...axis} />
      <YAxis {...axis} width={72} tickFormatter={(value) => grouped(value)} />
      {tip}
      {legend}
      {series}
    </>
  )
  if (widget.kind === 'line')
    return (
      <LineChart data={data.rows} margin={margin} {...picture}>
        {frame}
      </LineChart>
    )
  if (widget.kind === 'area')
    return (
      <AreaChart data={data.rows} margin={margin} {...picture}>
        {frame}
      </AreaChart>
    )
  return (
    <BarChart data={data.rows} margin={margin} {...picture}>
      {frame}
    </BarChart>
  )
}

/** What the chart shows, in words, for those who do not see it. */
function words(widget: Widget, data: ChartData, column: (name: string) => string): string {
  const metrics = (widget.metrics ?? []).map((one) => metricLabel(one, column)).join(' and ')
  const by = widget.category?.column ? ` by ${column(widget.category.column)}` : ''
  const split = widget.series?.column ? `, split by ${column(widget.series.column)}` : ''
  // The largest of the first series, where there is one to name.
  const first = data.series[0]
  const top = first
    ? data.rows.reduce<{ category: string; value: number } | null>((best, row) => {
        const value = row[first.key]
        return typeof value === 'number' && (!best || value > best.value)
          ? { category: String(row.category), value }
          : best
      }, null)
    : null
  const largest = top ? ` The largest is ${top.category} at ${grouped(top.value)}.` : ''
  return `${named[widget.kind] ?? 'Chart'} of ${metrics}${by}${split}: ${data.rows.length} groups.${largest}`
}

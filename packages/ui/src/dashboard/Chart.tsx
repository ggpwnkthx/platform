import { Box, Paper, Text, useComputedColorScheme, useMantineTheme } from '@mantine/core'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Label,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { nameOf } from '../app/names.ts'
import { useTable } from '../data/table.ts'
import { useSession } from '../session/session.ts'
import { Empty, Loaded } from '../ui/Page.tsx'
import { grouped } from '../ui/words.ts'
import {
  bucketData,
  type ChartData,
  chartData,
  type Point,
  pointData,
  type Spread,
} from './chartData.ts'
import { bound, type DrawnWidget, metricLabel } from './model.ts'
import type { Look } from './options.ts'
import { useBuckets, useGroups, usePoints } from './read.ts'

/**
 * The colours a chart draws its series in, in the order they are drawn: the theme's own, so
 * that a site's are the chart's. Past the last of them the colours come round again.
 */
const hues = ['blue', 'teal', 'grape', 'orange', 'cyan', 'pink', 'lime', 'gray'] as const

/** How tall a chart is drawn, whatever the card it stands in. */
const HEIGHT = 280

/** What a chart is drawn in: how tall it is, and what of its furniture it shows. */
interface Shown {
  look: Look
  /** Whether it fills the height it is given, as it does at full screen. */
  fill?: boolean
}

/** The height a chart is drawn at: the height of its card, or the one it is given. */
const tall = (fill?: boolean) => (fill ? '100%' : HEIGHT)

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
interface Ink {
  colour: (at: number) => string
  line: string
  words: string
}

function useInk(): Ink {
  const theme = useMantineTheme()
  const dark = useComputedColorScheme('light') === 'dark'
  return {
    colour: (at) => theme.colors[hues[at % hues.length]!]![dark ? 4 : 6]!,
    line: (dark ? theme.colors.dark[4] : theme.colors.gray[3])!,
    words: (dark ? theme.colors.gray[6] : theme.colors.gray[7])!,
  }
}

/** What a column of the widget's relation is called to the reader. */
function useColumn(widget: DrawnWidget) {
  const { presentations } = useSession()
  return (name: string) =>
    nameOf(presentations, widget.relation.schema, widget.relation.table, name)
}

/** A number as it is written where there is little room for it. */
const brief = (value: number) =>
  grouped(value).length > 10
    ? new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(
        value
      )
    : grouped(value)

/** The words of the axes, and the lines they stand on. */
const axes = (ink: Ink) => ({ tick: { fontSize: 12, fill: ink.words }, stroke: ink.line })

/**
 * A chart: what its groups come to, drawn by Recharts as the kind of chart the widget says
 * — a bar, a line or an area for each category and each of its series, or a pie of one
 * metric. The drawing is one picture to those who do not see it, and says in words what it
 * shows.
 */
export function Chart({ widget, look, fill }: { widget: DrawnWidget } & Shown) {
  const column = useColumn(widget)
  const ink = useInk()
  const groups = useGroups(widget)
  return (
    <Loaded query={groups}>
      {({ groups: read, more }) => {
        if (read.length === 0) return <Empty>No rows answer this widget.</Empty>
        const data = chartData(widget, read, column)
        return (
          <>
            <Box role="img" aria-label={words(widget, data, column)} h={fill ? '100%' : undefined}>
              {/* The drawing is the picture: its marks, its legend and its tooltip are not read. */}
              <Box aria-hidden h={tall(fill)}>
                <ResponsiveContainer width="100%" height="100%">
                  {drawn(widget, data, ink, look)}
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
function drawn(widget: DrawnWidget, data: ChartData, ink: Ink, look: Look) {
  const tip = look.tooltip ? <Tooltip formatter={(value) => grouped(value)} {...still} /> : null
  const legend = look.legend ? <Legend /> : null
  if (widget.kind === 'pie') {
    const whole = data.rows.reduce(
      (sum, row) => sum + (typeof row.value === 'number' ? row.value : 0),
      0
    )
    return (
      <PieChart {...picture}>
        <Pie
          data={data.rows}
          dataKey="value"
          nameKey="category"
          outerRadius="80%"
          innerRadius={widget.donut ? '55%' : 0}
          // Recharts makes the pie itself a stop for the tab key, which the drawing behind
          // the picture must not be.
          rootTabIndex={-1}
          {...still}
        >
          {data.rows.map((row, at) => (
            <Cell key={`${at}:${row.category}`} fill={ink.colour(at)} />
          ))}
          {widget.donut && (
            <Label position="center" fill={ink.words} fontSize={14} fontWeight={600}>
              {brief(whole)}
            </Label>
          )}
        </Pie>
        {tip}
        {legend}
      </PieChart>
    )
  }
  // Marks stand on one another only where there are series to stand.
  const stacked = !!widget.stacked && !!widget.series?.column
  const stack = stacked ? { stackId: 'one' } : {}
  const across = widget.kind === 'bar' && !!widget.horizontal
  const series = data.series.map((one, at) => {
    if (widget.kind === 'line')
      return (
        <Line
          key={one.key}
          dataKey={one.key}
          name={one.label}
          type="monotone"
          stroke={ink.colour(at)}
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
          stroke={ink.colour(at)}
          fill={ink.colour(at)}
          fillOpacity={stacked ? 0.6 : 0.2}
          {...stack}
          {...still}
        />
      )
    return (
      <Bar
        key={one.key}
        dataKey={one.key}
        name={one.label}
        fill={ink.colour(at)}
        {...stack}
        {...still}
      />
    )
  })
  const axis = axes(ink)
  const grid = look.grid ? <CartesianGrid stroke={ink.line} vertical={false} /> : null
  const frame = across ? (
    <>
      {look.grid && <CartesianGrid stroke={ink.line} horizontal={false} />}
      <XAxis type="number" {...axis} tickFormatter={(value) => grouped(value)} />
      <YAxis type="category" dataKey="category" {...axis} width={150} />
      {tip}
      {legend}
      {series}
    </>
  ) : (
    <>
      {grid}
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
function words(widget: DrawnWidget, data: ChartData, column: (name: string) => string): string {
  const metrics = (widget.metrics ?? []).map((one) => metricLabel(one, column)).join(' and ')
  const by = widget.category?.column ? ` by ${column(widget.category.column)}` : ''
  const split = widget.series?.column ? `, split by ${column(widget.series.column)}` : ''
  const what =
    widget.kind === 'pie'
      ? widget.donut
        ? 'Donut chart'
        : 'Pie chart'
      : (named[widget.kind] ?? 'Chart')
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
  const whole =
    widget.kind === 'pie' && widget.donut
      ? ` The whole is ${grouped(data.rows.reduce((sum, row) => sum + (typeof row.value === 'number' ? row.value : 0), 0))}.`
      : ''
  const ways = [
    widget.horizontal ? 'drawn across' : null,
    widget.stacked ? 'stacked' : null,
  ].filter(Boolean)
  const how = ways.length ? ` The marks are ${ways.join(' and ')}.` : ''
  return `${what} of ${metrics}${by}${split}: ${data.rows.length} groups.${largest}${whole}${how}`
}

/**
 * A histogram: how the values of a column are spread over equal buckets between the lowest
 * of them and the highest, one bar for each bucket. A bucket with no row in it is a bar of
 * no height.
 */
export function Histogram({ widget, look, fill }: { widget: DrawnWidget } & Shown) {
  const column = useColumn(widget)
  const ink = useInk()
  const read = useBuckets(widget)
  return (
    <Loaded query={read}>
      {(spread) => {
        if (!spread.counts.length) return <Empty>No rows answer this widget.</Empty>
        const data = bucketData(spread)
        return (
          <Box
            role="img"
            aria-label={bucketWords(widget, spread, data, column)}
            h={fill ? '100%' : undefined}
          >
            <Box aria-hidden h={tall(fill)}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.rows} margin={margin} barCategoryGap={0} {...picture}>
                  {look.grid && <CartesianGrid stroke={ink.line} vertical={false} />}
                  <XAxis dataKey="category" {...axes(ink)} />
                  <YAxis {...axes(ink)} width={72} allowDecimals={false} />
                  {look.tooltip && <Tooltip formatter={(value) => grouped(value)} {...still} />}
                  <Bar dataKey="value" name="Rows" fill={ink.colour(0)} {...still} />
                </BarChart>
              </ResponsiveContainer>
            </Box>
          </Box>
        )
      }}
    </Loaded>
  )
}

/** What a histogram shows, in words, for those who do not see it. */
function bucketWords(
  widget: DrawnWidget,
  spread: Spread,
  data: ChartData,
  column: (name: string) => string
): string {
  const of = column(widget.x?.column ?? '')
  if (spread.width <= 0)
    return `Histogram of ${of}: every row holds ${grouped(spread.low)}, ${spread.counts[0] ?? 0} rows.`
  const fullest = data.rows.reduce<{ category: string; value: number } | null>((best, row) => {
    const held = row.value
    return typeof held === 'number' && (!best || held > best.value)
      ? { category: String(row.category), value: held }
      : best
  }, null)
  const most = fullest
    ? ` The fullest is ${fullest.category} with ${grouped(fullest.value)} rows.`
    : ''
  return `Histogram of ${of} in ${spread.counts.length} buckets, from ${grouped(spread.low)} to ${grouped(spread.high)}.${most}`
}

/**
 * A scatter plot: a point for each row, at the two numbers it holds. Where a column splits
 * the rows into series each series is drawn in a colour of its own, and named in the legend.
 */
export function Plot({ widget, look, fill }: { widget: DrawnWidget } & Shown) {
  const column = useColumn(widget)
  const ink = useInk()
  const t = useTable(widget.relation.schema, widget.relation.table)
  const read = usePoints(widget, t.data)
  const along = column(widget.x?.column ?? '')
  const up = column(widget.y?.column ?? '')
  const tip = ({
    active,
    payload,
  }: {
    active?: boolean
    payload?: readonly { payload?: unknown }[]
  }) => {
    const point = payload?.[0]?.payload as Point | undefined
    if (!active || !point) return null
    return (
      <Paper withBorder shadow="sm" radius="md" px="sm" py="xs">
        {point.label && (
          <Text size="xs" fw={600}>
            {point.label}
          </Text>
        )}
        <Text size="xs">
          {along}: {grouped(point.x)}
        </Text>
        <Text size="xs">
          {up}: {grouped(point.y)}
        </Text>
      </Paper>
    )
  }
  return (
    <Loaded query={t}>
      {() => (
        <Loaded query={read}>
          {({ rows }) => {
            const sets = pointData(widget, rows)
            if (!sets.length) return <Empty>No rows answer this widget.</Empty>
            const points = sets.reduce((count, set) => count + set.points.length, 0)
            const series = sets.length > 1 ? ` in ${sets.length} series` : ''
            return (
              <>
                <Box
                  role="img"
                  aria-label={`Scatter plot of ${up} by ${along}: ${points} points${series}.`}
                  h={fill ? '100%' : undefined}
                >
                  <Box aria-hidden h={tall(fill)}>
                    <ResponsiveContainer width="100%" height="100%">
                      <ScatterChart margin={margin} {...picture}>
                        {look.grid && <CartesianGrid stroke={ink.line} />}
                        <XAxis type="number" dataKey="x" name={along} {...axes(ink)} />
                        <YAxis type="number" dataKey="y" name={up} {...axes(ink)} width={72} />
                        {look.tooltip && <Tooltip content={tip} {...still} />}
                        {look.legend && sets.length > 1 && <Legend />}
                        {sets.map((set, at) => (
                          <Scatter
                            key={set.name || 'all'}
                            name={set.name || undefined}
                            data={set.points}
                            fill={ink.colour(at)}
                            {...still}
                          />
                        ))}
                      </ScatterChart>
                    </ResponsiveContainer>
                  </Box>
                </Box>
                {rows.length >= bound(widget, 500, 2000) && (
                  <Text size="xs" c="dimmed" role="status">
                    These are the first {rows.length} rows, and there may be more. Narrow the filter
                    to reach the others.
                  </Text>
                )}
              </>
            )
          }}
        </Loaded>
      )}
    </Loaded>
  )
}

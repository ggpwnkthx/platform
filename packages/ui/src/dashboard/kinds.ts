/**
 * The kinds of widget the interface draws, and what each one is. One table, that the model
 * reads for what a widget of a kind holds and how wide it is drawn, the settings sheet for
 * what it asks, and the cards for what draws them — so that a kind is described once.
 */

/** The parts of a widget beside its relation, its filter, its width and its options. */
export const parts = [
  'category',
  'series',
  'metrics',
  'sort',
  'columns',
  'limit',
  'stacked',
  'horizontal',
  'donut',
  'trend',
  'body',
  'link',
  'target',
  'at',
  'period',
  'better',
  'label',
  'x',
  'y',
  'buckets',
] as const

/** A part of a widget, as a kind names the ones it holds. */
export type Held = (typeof parts)[number]

/** What a kind reads a number of, and the most it may ask for. */
export interface Bound {
  label: string
  usual: number
  most: number
}

/** A kind of widget: what it is called, what it holds, and how it is drawn. */
export interface Kind {
  value: string
  /** What the kind is, in the words of the picker. */
  label: string
  /** What the picker lists it under. */
  group: 'Numbers' | 'Rows' | 'Charts' | 'Tables' | 'Words'
  /** How wide it is drawn, of the twelve columns of the page, where the widget does not say. */
  span: number
  /** What a widget of the kind holds; what another kind holds is left out of it. */
  holds: readonly Held[]
  /** Whether it adds up metrics. */
  addsUp: boolean
  /** Whether it is drawn from the groups of a category. */
  grouped: boolean
  /** Which of the charts draws it, where a chart does. */
  chart?: 'grouped' | 'histogram' | 'plot'
  /** The most metrics it has room for, where it has room for no more. */
  mostMetrics?: number
  /** What it reads a number of, where it reads a number of something. */
  limit?: Bound
}

/** The most groups a chart, a heatmap or a pivot table reads. */
const groups: Bound = { label: 'The most groups to read', usual: 500, most: 1000 }

/** Every kind the interface draws, in the order the picker offers them. */
export const kinds: Kind[] = [
  {
    value: 'stat',
    label: 'Stat — what something comes to',
    group: 'Numbers',
    span: 4,
    holds: ['metrics', 'trend'],
    addsUp: true,
    grouped: false,
  },
  {
    value: 'kpis',
    label: 'KPI row — several numbers, each of its own rows',
    group: 'Numbers',
    span: 12,
    holds: ['metrics'],
    addsUp: true,
    grouped: false,
  },
  {
    value: 'progress',
    label: 'Progress — how near a target it is',
    group: 'Numbers',
    span: 4,
    holds: ['metrics', 'target'],
    addsUp: true,
    grouped: false,
    mostMetrics: 1,
  },
  {
    value: 'change',
    label: 'Change — this period against the one before',
    group: 'Numbers',
    span: 4,
    holds: ['metrics', 'at', 'period', 'better'],
    addsUp: true,
    grouped: false,
    mostMetrics: 1,
  },
  {
    value: 'ratio',
    label: 'Ratio — one number as a share of another',
    group: 'Numbers',
    span: 4,
    holds: ['metrics'],
    addsUp: true,
    grouped: false,
    mostMetrics: 2,
  },
  {
    value: 'table',
    label: 'Table — the rows themselves',
    group: 'Rows',
    span: 12,
    holds: ['columns', 'sort', 'limit'],
    addsUp: false,
    grouped: false,
    limit: { label: 'The most rows to read', usual: 100, most: 1000 },
  },
  {
    value: 'list',
    label: 'Recent — the newest rows, one line each',
    group: 'Rows',
    span: 6,
    holds: ['at', 'label', 'limit'],
    addsUp: false,
    grouped: false,
    limit: { label: 'The most rows to read', usual: 10, most: 100 },
  },
  {
    value: 'bar',
    label: 'Bar — a bar for each group',
    group: 'Charts',
    span: 6,
    holds: ['category', 'series', 'metrics', 'sort', 'limit', 'stacked', 'horizontal'],
    addsUp: true,
    grouped: true,
    chart: 'grouped',
    limit: groups,
  },
  {
    value: 'line',
    label: 'Line — a line through the groups',
    group: 'Charts',
    span: 6,
    holds: ['category', 'series', 'metrics', 'sort', 'limit'],
    addsUp: true,
    grouped: true,
    chart: 'grouped',
    limit: groups,
  },
  {
    value: 'area',
    label: 'Area — a line with the ground under it',
    group: 'Charts',
    span: 6,
    holds: ['category', 'series', 'metrics', 'sort', 'limit', 'stacked'],
    addsUp: true,
    grouped: true,
    chart: 'grouped',
    limit: groups,
  },
  {
    value: 'pie',
    label: 'Pie — a slice for each group',
    group: 'Charts',
    span: 6,
    holds: ['category', 'metrics', 'sort', 'limit', 'donut'],
    addsUp: true,
    grouped: true,
    chart: 'grouped',
    mostMetrics: 1,
    limit: groups,
  },
  {
    value: 'heatmap',
    label: 'Heatmap — a shade for each group and series',
    group: 'Charts',
    span: 6,
    holds: ['category', 'series', 'metrics', 'sort', 'limit'],
    addsUp: true,
    grouped: true,
    mostMetrics: 1,
    limit: groups,
  },
  {
    value: 'histogram',
    label: 'Histogram — how a number is spread',
    group: 'Charts',
    span: 6,
    holds: ['x', 'buckets'],
    addsUp: false,
    grouped: false,
    chart: 'histogram',
  },
  {
    value: 'scatter',
    label: 'Scatter — a point for each row',
    group: 'Charts',
    span: 6,
    holds: ['x', 'y', 'label', 'series', 'limit'],
    addsUp: false,
    grouped: false,
    chart: 'plot',
    limit: { label: 'The most points to read', usual: 500, most: 2000 },
  },
  {
    value: 'pivot',
    label: 'Pivot — the groups as a table of series',
    group: 'Tables',
    span: 12,
    holds: ['category', 'series', 'metrics', 'sort', 'limit'],
    addsUp: true,
    grouped: true,
    mostMetrics: 1,
    limit: groups,
  },
  {
    value: 'text',
    label: 'Text — words, and a link',
    group: 'Words',
    span: 6,
    holds: ['body', 'link'],
    addsUp: false,
    grouped: false,
  },
]

/** A kind by its name; nothing, where the interface does not draw that kind. */
export const kindOf = (kind: string): Kind | undefined => kinds.find((one) => one.value === kind)

/**
 * The kinds, as a Select reads them: each under the group it is listed in. A kind is told
 * which group it stands under by the group it is listed in, and carries nothing of the
 * group itself: a choice that says it is a group is read as a group.
 */
export const kindGroups = [...new Set(kinds.map((one) => one.group))].map((group) => ({
  group,
  items: kinds.filter((one) => one.group === group).map(({ value, label }) => ({ value, label })),
}))

/** Whether a kind is one of the charts Recharts draws. */
export const isChart = (kind: string): boolean => !!kindOf(kind)?.chart

/** Whether a kind is drawn from the groups of a category. */
export const isGrouped = (kind: string): boolean => kindOf(kind)?.grouped ?? false

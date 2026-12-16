import { describe, expect, test } from 'bun:test'
import type { Catalog, DashboardRow, Filter, RoleInfo, TableColumn } from '@platform/core'
import { bucketData, chartData, pointData } from '../src/dashboard/chartData.ts'
import {
  aggregateOf,
  blankDraft,
  blankWidget,
  bound,
  copyOf,
  changeOf,
  definitionOf,
  draftOf,
  drawnOf,
  type DrawnWidget,
  filterWords,
  histogramOf,
  metricLabel,
  metricWords,
  newId,
  ownFields,
  partsOf,
  pointsOf,
  problemOf,
  problemOfWidget,
  readFilter,
  readWidgets,
  recentOf,
  relationKey,
  relationsOf,
  rowsOf,
  said,
  shareOptions,
  spanOf,
  totalsOf,
  trendOf,
  turnedTo,
  type Draft,
  type Widget,
  type WidgetMetric,
} from '../src/dashboard/model.ts'
import { isChart, isGrouped, kindGroups, kindOf, kinds, parts } from '../src/dashboard/kinds.ts'
import { apart, keptOf, lookOf, usual } from '../src/dashboard/options.ts'
import { forgetDraft, keepDraft, keptDraft } from '../src/dashboard/draft.ts'
import type { Table } from '../src/data/table.ts'

/**
 * What a saved dashboard holds, as the interface reads it: the widgets it was saved with,
 * what each asks of its relation, and the parts a reader's dashboards are listed under.
 */

/** A column of a table, as the interface meets it. */
const column = (name: string, over: Record<string, unknown> = {}): TableColumn =>
  ({
    name,
    label: name,
    column: { can_select: true },
    system: false,
    views: {},
    ...over,
  }) as unknown as TableColumn

const objectives: Table = {
  schema: 'campaigns',
  table: 'objectives',
  columns: [
    column('id', { system: true }),
    column('name'),
    column('budget'),
    column('cpm', { column: { can_select: false } }),
    column('notes', { views: { list: 'hide' } }),
  ],
  reaches: {},
  label: 'name',
  mayInsert: false,
  mayUpdate: false,
  mayDelete: false,
  keepsVersions: true,
  mayLink: {},
  further: () => ({}),
}

const widget = (over: Partial<DrawnWidget> = {}): DrawnWidget => ({
  id: 'e4d1',
  name: 'Objectives',
  kind: 'table',
  relation: { schema: 'campaigns', table: 'objectives' },
  ...over,
})

/** A card of words: a widget that is drawn from no relation. */
const card = (over: Partial<Widget> = {}): Widget => ({
  id: 'n1',
  name: 'A note',
  kind: 'text',
  ...over,
})

describe('what a saved dashboard holds', () => {
  test('is the widgets it was saved with, and nothing it was not', () => {
    const drawn = readWidgets({
      widgets: [
        { ...widget(), color: 'red', columns: [{ column: 'name' }] },
        widget({ id: 'e4d2', name: 'What they come to', kind: 'stat' }),
      ],
      layout: 'grid',
    })
    expect(drawn?.map((one) => one.key)).toEqual(['0:e4d1', '1:e4d2'])
    expect(drawn?.[0]?.widget).toEqual({ ...widget(), columns: [{ column: 'name' }] })
    expect(drawn?.[1]?.name).toBe('What they come to')
    // What was saved is kept as it was saved, beside what is read of it.
    expect(drawn?.[0]?.raw).toMatchObject({ color: 'red' })
  })

  test('is one widget with no widget to draw, where a widget cannot be read', () => {
    const drawn = readWidgets({
      widgets: [
        { id: 'e4d1', name: 'Broken', kind: 'stat' },
        42,
        { ...widget(), metrics: [{ column: 'budget', aggregate: 'total' }] },
      ],
    })
    expect(drawn?.map((one) => ({ key: one.key, name: one.name, widget: one.widget }))).toEqual([
      { key: '0', name: 'Broken', widget: null },
      { key: '1', name: 'A widget', widget: null },
      { key: '2', name: 'Objectives', widget: null },
    ])
    // A widget that could not be read is written again as it was saved.
    expect(drawn?.map((one) => one.raw)).toEqual([
      { id: 'e4d1', name: 'Broken', kind: 'stat' },
      42,
      { ...widget(), metrics: [{ column: 'budget', aggregate: 'total' }] },
    ])
  })

  test('is a card of words, though it is drawn from no relation', () => {
    const note = card({
      body: 'What this shows.',
      link: { label: 'The rows', relation: { schema: 'campaigns', table: 'objectives' } },
    })
    expect(readWidgets({ widgets: [note] })?.[0]?.widget).toEqual(note)
    // A widget of another kind that names no relation is not one to draw.
    const loose = { id: 's1', name: 'A number', kind: 'stat', metrics: [{ aggregate: 'count' }] }
    expect(readWidgets({ widgets: [loose] })?.[0]).toMatchObject({ name: 'A number', widget: null })
  })

  test('is nothing at all where what was saved is not a list of widgets', () => {
    for (const definition of [{}, { widgets: {} }, { widgets: null }, [], null, 'widgets'])
      expect(readWidgets(definition)).toBeNull()
  })

  test('is a filter as a list holds one, as far as a condition follows relations', () => {
    const condition = (hops: number): unknown => ({
      column: 'tenants',
      op: 'has_any',
      value: null,
      ...(hops > 0 ? { where: condition(hops - 1) } : {}),
    })
    const reached = (hops: number) =>
      readWidgets({
        widgets: [
          {
            ...widget(),
            filter: { groups: [{ any: false, conditions: [condition(hops)] }] },
          },
        ],
      })
    // A condition follows three relations, and the last is asked of its own rows: what lies
    // below is left out, as it is in an address.
    const read = (hops: number) => reached(hops)?.[0]?.widget?.filter?.groups[0]?.conditions[0]
    expect(read(3)?.where?.where?.where).toBeDefined()
    expect(read(4)?.where?.where?.where?.where).toBeUndefined()
  })
})

describe('what a widget of rows asks of its relation', () => {
  test('is the columns it names, in their order, where the reader may read them', () => {
    const { shown } = rowsOf(
      widget({ columns: [{ column: 'budget' }, { column: 'cpm' }, { column: 'name' }] }),
      objectives
    )
    expect(shown.map((c) => c.name)).toEqual(['budget', 'name'])
  })

  test('is every column a list shows, where it names none', () => {
    const { shown } = rowsOf(widget(), objectives)
    expect(shown.map((c) => c.name)).toEqual(['name', 'budget'])
  })

  test('is the filter, the order and the bound it was saved with', () => {
    const filter: Filter = {
      groups: [{ any: false, conditions: [{ column: 'name', op: 'eq', value: 'x' }] }],
    }
    const { asked, limit } = rowsOf(
      widget({
        filter,
        sort: [{ column: 'budget', descending: true }, { column: 'name' }, { metric: 0 }],
        limit: 20,
      }),
      objectives
    )
    expect(asked).toEqual({ filter, search: '', sort: ['-budget', 'name'] })
    expect(limit).toBe(20)
  })
})

describe('what a widget that adds up asks of its relation', () => {
  const grouped = widget({
    kind: 'bar',
    category: { column: 'name' },
    series: { column: 'budget' },
    metrics: [{ column: 'budget', aggregate: 'sum' }, { aggregate: 'count' }],
    sort: [
      { column: 'name' },
      { column: 'budget', descending: true },
      { column: 'notes' },
      { metric: 1, descending: true },
      { metric: 7 },
      {},
    ],
  })

  test('is its groups, and the order of the answer', () => {
    expect(aggregateOf(grouped)).toMatchObject({
      schema: 'campaigns',
      table: 'objectives',
      category: 'name',
      series: 'budget',
      metrics: grouped.metrics,
      // A column that is neither the category nor the series, and a metric that is not
      // there, are not in the answer: they order nothing.
      sort: ['category', '-series', '-count'],
    })
  })

  test('is the totals, where one number is asked for', () => {
    expect(totalsOf(grouped)).toMatchObject({ category: null, series: null, sort: [] })
    expect(totalsOf(widget({ kind: 'stat' })).metrics).toEqual([])
  })
})

describe('what each kind of widget asks of its relation', () => {
  /** The objectives, with the kinds of column the newer widgets are drawn from. */
  const measured: Table = {
    ...objectives,
    columns: [
      column('id', { system: true }),
      column('name'),
      column('budget', { kind: 'number' }),
      column('cpm', { kind: 'number', column: { can_select: false } }),
      column('starts_at', { kind: 'moment' }),
      column('ends_at', { kind: 'moment', column: { can_select: false } }),
    ],
  }
  const of = (over: Partial<DrawnWidget>) => widget({ kind: 'stat', ...over })

  test('is a number of its own rows, where one of its metrics is narrowed', () => {
    const filter: Filter = {
      groups: [{ any: false, conditions: [{ column: 'name', op: 'eq', value: 'x' }] }],
    }
    const own: Filter = {
      groups: [{ any: false, conditions: [{ column: 'currency', op: 'eq', value: 'USD' }] }],
    }
    const narrowed: WidgetMetric = { column: 'budget', aggregate: 'sum', filter }
    // Every group is asked: the widget's own, and then the one its metric adds.
    expect(totalsOf(of({ kind: 'kpis', filter: own }), narrowed)).toEqual({
      schema: 'campaigns',
      table: 'objectives',
      filter: { groups: [...own.groups, ...filter.groups] },
      category: null,
      series: null,
      metrics: [narrowed],
      sort: [],
    })
  })

  test('is the line behind a number: its first metric, by period, the latest first', () => {
    const stat = of({
      metrics: [{ column: 'budget', aggregate: 'sum' }, { aggregate: 'count' }],
      trend: { column: 'starts_at', period: 'month' },
    })
    const first = stat.metrics![0]!
    expect(trendOf(stat)).toEqual({
      schema: 'campaigns',
      table: 'objectives',
      filter: { groups: [] },
      category: { column: 'starts_at', period: 'month' },
      metrics: [first],
      sort: ['-category'],
    })
    expect(trendOf(of({ metrics: [{ aggregate: 'count' }] }))).toBeNull()
  })

  test('is a change: one metric over a period, cut from the column that says when', () => {
    expect(
      changeOf(
        of({
          kind: 'change',
          at: { column: 'starts_at' },
          period: 'quarter',
          metrics: [{ aggregate: 'count' }],
        })
      )
    ).toEqual({
      schema: 'campaigns',
      table: 'objectives',
      filter: { groups: [] },
      column: 'starts_at',
      period: 'quarter',
      metric: { aggregate: 'count' },
    })
  })

  test('is a histogram: the column it spreads, over ten buckets where it does not say', () => {
    const asked = (over: Partial<DrawnWidget>) =>
      histogramOf(of({ kind: 'histogram', x: { column: 'budget' }, ...over }))
    expect(asked({})).toEqual({
      schema: 'campaigns',
      table: 'objectives',
      filter: { groups: [] },
      column: 'budget',
      buckets: 10,
    })
    expect(asked({ buckets: 500 }).buckets).toBe(50)
    expect(asked({ buckets: 0 }).buckets).toBe(2)
  })

  test('is a scatter plot: the numbers of each row the reader may read, from left to right', () => {
    const { columns, asked, limit } = pointsOf(
      of({
        kind: 'scatter',
        x: { column: 'budget' },
        y: { column: 'cpm' },
        label: { column: 'name' },
        series: { column: 'ends_at' },
      }),
      measured
    )
    // A column the reader may not read is never named.
    expect(columns).toEqual(['budget', 'name'])
    expect(asked).toEqual({ filter: { groups: [] }, search: '', sort: ['budget', 'cpm'] })
    expect(limit).toBe(500)
    const many = of({
      kind: 'scatter',
      x: { column: 'budget' },
      y: { column: 'budget' },
      limit: 9000,
    })
    expect(pointsOf(many, measured).limit).toBe(2000)
  })

  test('is a list of recent rows: what names a row and when it belongs, newest first', () => {
    const { columns, asked, limit } = recentOf(
      of({ kind: 'list', at: { column: 'starts_at' }, label: { column: 'name' } }),
      measured
    )
    expect(columns).toEqual(['id', 'name', 'starts_at'])
    expect(asked).toEqual({ filter: { groups: [] }, search: '', sort: ['-starts_at'] })
    expect(limit).toBe(10)
  })
})

describe('what a widget is held to', () => {
  test('is a bound a widget may hold', () => {
    expect(bound(widget(), 100)).toBe(100)
    expect(bound(widget({ limit: 20 }), 100)).toBe(20)
    expect(bound(widget({ limit: 0 }), 100)).toBe(1)
    expect(bound(widget({ limit: 5000 }), 100)).toBe(1000)
    expect(bound(widget({ limit: Number.NaN }), 100)).toBe(100)
  })

  test('is a width of the twelve columns of the page', () => {
    expect(spanOf(widget({ kind: 'stat' }))).toBe(4)
    expect(spanOf(widget({ kind: 'table' }))).toBe(12)
    expect(spanOf(widget({ kind: 'bar' }))).toBe(6)
    expect(spanOf(widget({ kind: 'pie' }))).toBe(6)
    expect(spanOf(widget({ kind: 'table', span: 6 }))).toBe(6)
    expect(spanOf(widget({ kind: 'table', span: 99 }))).toBe(12)
    expect(spanOf(widget({ kind: 'table', span: 0 }))).toBe(1)
    // Each kind is drawn as wide as it is usually read.
    expect(spanOf(widget({ kind: 'kpis' }))).toBe(12)
    expect(spanOf(widget({ kind: 'progress' }))).toBe(4)
    expect(spanOf(widget({ kind: 'change' }))).toBe(4)
    expect(spanOf(widget({ kind: 'ratio' }))).toBe(4)
    expect(spanOf(widget({ kind: 'list' }))).toBe(6)
    expect(spanOf(widget({ kind: 'heatmap' }))).toBe(6)
    expect(spanOf(widget({ kind: 'histogram' }))).toBe(6)
    expect(spanOf(widget({ kind: 'scatter' }))).toBe(6)
    expect(spanOf(widget({ kind: 'pivot' }))).toBe(12)
    expect(spanOf(card())).toBe(6)
  })

  test('is a name for each of its numbers, and what narrows it', () => {
    const label = (name: string) => name
    const filter: Filter = {
      groups: [
        {
          any: false,
          conditions: [
            { column: 'currency', op: 'eq', value: 'USD' },
            { column: 'budget', op: 'gt', value: 100 },
          ],
        },
        { any: true, conditions: [{ column: 'name', op: 'is_null', value: null }] },
      ],
    }
    expect(filterWords(undefined, label)).toBe('')
    expect(filterWords(filter, label)).toBe(
      '(currency is USD and budget is above 100) and name is empty'
    )
    expect(metricWords({ column: 'budget', aggregate: 'sum' }, label)).toBe('Sum of budget')
    expect(metricWords({ column: 'budget', aggregate: 'sum', filter }, label)).toBe(
      'Sum of budget where (currency is USD and budget is above 100) and name is empty'
    )
  })

  test('is what each kind of number is short of', () => {
    const sum: WidgetMetric[] = [{ column: 'budget', aggregate: 'sum' }]
    expect(problemOfWidget(widget({ kind: 'stat', metrics: sum }))).toBeNull()
    expect(
      problemOfWidget(
        widget({ kind: 'stat', metrics: sum, trend: { column: 'starts_at', period: 'month' } })
      )
    ).toBeNull()
    expect(
      problemOfWidget(
        widget({ kind: 'stat', metrics: sum, trend: { column: 'starts_at' } as never })
      )
    ).toBe('A line behind a number is drawn from a column of moments, by a period.')
    expect(problemOfWidget(widget({ kind: 'kpis', metrics: [] }))).toBe(
      'A KPI row adds up at least one thing.'
    )
    const count: WidgetMetric[] = [{ aggregate: 'count' }]
    expect(problemOfWidget(widget({ kind: 'progress', metrics: count }))).toBe(
      'Set the target it is measured against.'
    )
    expect(problemOfWidget(widget({ kind: 'progress', metrics: count, target: 100 }))).toBeNull()
    expect(
      problemOfWidget(widget({ kind: 'progress', metrics: [...count, ...sum], target: 100 }))
    ).toBe('A progress is of one metric.')
    expect(problemOfWidget(widget({ kind: 'change', metrics: count }))).toBe(
      'Choose the column that says when a row belongs to a period.'
    )
    expect(
      problemOfWidget(
        widget({ kind: 'change', metrics: count, at: { column: 'starts_at' }, period: 'month' })
      )
    ).toBeNull()
    expect(problemOfWidget(widget({ kind: 'ratio', metrics: count }))).toBe(
      'A ratio is of two metrics.'
    )
    expect(
      problemOfWidget(
        widget({
          kind: 'ratio',
          metrics: [{ aggregate: 'count' }, { column: 'budget', aggregate: 'avg' }],
        })
      )
    ).toBe('A ratio is of counts and sums.')
    expect(
      problemOfWidget(widget({ kind: 'ratio', metrics: [{ aggregate: 'count' }, ...sum] }))
    ).toBeNull()
  })

  test('is what a list, a histogram, a scatter plot, a heatmap and a pivot table are short of', () => {
    const count: WidgetMetric[] = [{ aggregate: 'count' }]
    expect(problemOfWidget(widget({ kind: 'list', label: { column: 'name' } }))).toBe(
      'Choose the column that says when a row belongs to a period.'
    )
    expect(problemOfWidget(widget({ kind: 'list', at: { column: 'starts_at' } }))).toBe(
      'Choose the column that names each row.'
    )
    expect(
      problemOfWidget(
        widget({ kind: 'list', at: { column: 'starts_at' }, label: { column: 'name' } })
      )
    ).toBeNull()
    expect(problemOfWidget(widget({ kind: 'histogram' }))).toBe(
      'Choose the column whose values are spread.'
    )
    expect(problemOfWidget(widget({ kind: 'histogram', x: { column: 'budget' } }))).toBeNull()
    expect(problemOfWidget(widget({ kind: 'scatter', y: { column: 'budget' } }))).toBe(
      'Choose the column along the bottom.'
    )
    expect(problemOfWidget(widget({ kind: 'scatter', x: { column: 'budget' } }))).toBe(
      'Choose the column up the side.'
    )
    expect(
      problemOfWidget(widget({ kind: 'scatter', x: { column: 'budget' }, y: { column: 'cpm' } }))
    ).toBeNull()
    const grouped = { category: { column: 'name' }, metrics: count }
    expect(problemOfWidget(widget({ kind: 'heatmap', ...grouped }))).toBe(
      'Choose the column that splits each group into series.'
    )
    expect(
      problemOfWidget(
        widget({
          kind: 'heatmap',
          ...grouped,
          series: { column: 'budget' },
          metrics: [{ aggregate: 'count' }, { column: 'budget', aggregate: 'sum' }],
        })
      )
    ).toBe('A heatmap is of one metric.')
    expect(
      problemOfWidget(widget({ kind: 'pivot', ...grouped, series: { column: 'budget' } }))
    ).toBeNull()
    expect(problemOfWidget(widget({ kind: 'bar', ...grouped, stacked: true }))).toBe(
      'A stacked chart is split into series.'
    )
    expect(
      problemOfWidget(
        widget({ kind: 'bar', ...grouped, series: { column: 'budget' }, stacked: true })
      )
    ).toBeNull()
  })

  test('is what a card of words is short of', () => {
    expect(problemOfWidget(card())).toBe('Write what the card says.')
    expect(problemOfWidget(card({ body: 'What this shows.' }))).toBeNull()
    expect(problemOfWidget(card({ body: 'x', link: { label: 'Go' } }))).toBe(
      'Choose where the link leads, or leave it out.'
    )
    expect(
      problemOfWidget(card({ body: 'x', link: { relation: { schema: 'campaigns', table: '' } } }))
    ).toBe('Choose the relation the link leads to.')
    expect(
      problemOfWidget(
        card({ body: 'x', link: { relation: { schema: 'campaigns', table: 'objectives' } } })
      )
    ).toBeNull()
    expect(problemOfWidget(card({ body: 'x', link: { dashboard: '6f1c' } }))).toBeNull()
  })

  test('is a name for each of its numbers', () => {
    const label = (name: string) => name.replace(/_/g, ' ')
    expect(metricLabel({ aggregate: 'count' }, label)).toBe('Rows')
    expect(metricLabel({ column: 'budget', aggregate: 'sum' }, label)).toBe('Sum of budget')
    expect(metricLabel({ column: 'budget', aggregate: 'avg' }, label)).toBe('Average of budget')
    expect(metricLabel({ column: 'budget', aggregate: 'min' }, label)).toBe('Minimum of budget')
    expect(metricLabel({ column: 'budget', aggregate: 'max' }, label)).toBe('Maximum of budget')
  })
})

describe('the parts a reader’s dashboards are listed under', () => {
  const entry = (id: string, created_by: string, shared_with: string | null) =>
    ({ id, name: id, notes: null, shared_with, created_by, version: 1 }) as const

  test('are their own, those shared with somebody, and the rest', () => {
    const parts = partsOf(
      [
        entry('mine', 'alice', null),
        entry('theirs', 'admin', 'viewers'),
        entry('kept', 'admin', null),
        entry('everyones', 'bob', 'public'),
      ],
      'alice'
    )
    expect(parts.map((part) => [part.title, part.entries.map((one) => one.id)])).toEqual([
      ['Yours', ['mine']],
      ['Shared with you', ['theirs', 'everyones']],
      ['Others’', ['kept']],
    ])
  })

  test('are none at all where there is no dashboard to list', () => {
    expect(partsOf([], 'alice')).toEqual([])
  })
})

describe('what a reader’s own scope adds to what a widget asks', () => {
  const scope: Filter = {
    groups: [{ any: false, conditions: [{ column: 'currency', op: 'eq', value: 'USD' }] }],
  }
  const own: Filter = {
    groups: [{ any: true, conditions: [{ column: 'name', op: 'contains', value: 'x' }] }],
  }
  const narrowed: WidgetMetric = { column: 'budget', aggregate: 'sum', filter: own }
  const measured: Table = {
    ...objectives,
    columns: [
      column('id', { system: true }),
      column('name'),
      column('budget', { kind: 'number' }),
      column('starts_at', { kind: 'moment' }),
    ],
  }
  const stat = widget({
    kind: 'stat',
    filter: own,
    metrics: [narrowed, { aggregate: 'count' }],
    trend: { column: 'starts_at', period: 'month' },
    at: { column: 'starts_at' },
    period: 'month',
    x: { column: 'budget' },
    y: { column: 'budget' },
  })
  /** What holds the rows of each read: the widget's own filter, and what the metric adds. */
  const held = (...more: Filter[]) => ({
    groups: more.flatMap((one) => one.groups),
  })

  test('is every group the reader holds, asked with every group the widget asks', () => {
    expect(aggregateOf(stat, scope).filter).toEqual(held(own, scope))
    // A metric's own rows are narrowed as well, and the reader's scope is asked of both.
    expect(totalsOf(stat, narrowed, scope).filter).toEqual(held(own, own, scope))
    expect(trendOf(stat, scope)?.filter).toEqual(held(own, own, scope))
    expect(changeOf(stat, scope).filter).toEqual(held(own, scope))
    expect(histogramOf(stat, scope).filter).toEqual(held(own, scope))
    expect(rowsOf(stat, objectives, scope).asked.filter).toEqual(held(own, scope))
    expect(pointsOf(stat, measured, scope).asked.filter).toEqual(held(own, scope))
    expect(recentOf(stat, measured, scope).asked.filter).toEqual(held(own, scope))
  })

  test('is nothing at all, where the reader has narrowed nothing', () => {
    expect(aggregateOf(stat).filter).toEqual(held(own))
    expect(totalsOf(stat).filter).toEqual(held(own))
    expect(totalsOf(stat, narrowed).filter).toEqual(held(own, own))
    expect(trendOf(stat)?.filter).toEqual(held(own, own))
    expect(changeOf(stat).filter).toEqual(held(own))
    expect(histogramOf(stat).filter).toEqual(held(own))
    expect(rowsOf(stat, objectives).asked.filter).toEqual(held(own))
    expect(pointsOf(stat, measured).asked.filter).toEqual(held(own))
    expect(recentOf(stat, measured).asked.filter).toEqual(held(own))
    // And what the widget asks is not changed by being read within a scope.
    expect(totalsOf(stat, narrowed, scope)).toMatchObject({
      category: null,
      series: null,
      metrics: [narrowed],
      sort: [],
    })
  })
})

describe('the relations a dashboard is drawn from', () => {
  test('are each named once, in the order they are first drawn from', () => {
    const drawn = readWidgets({
      widgets: [
        widget(),
        card({ id: 'n1' }),
        widget({ id: 'e4d2' }),
        widget({ id: 'e4d3', relation: { schema: 'campaigns', table: 'contracts' } }),
        { id: 'x', name: 'Odd' },
        widget({ id: 'e4d4', relation: { schema: '', table: '' } }),
      ],
    })!
    expect(relationsOf(drawn)).toEqual([
      { schema: 'campaigns', table: 'objectives' },
      { schema: 'campaigns', table: 'contracts' },
    ])
    expect(relationKey({ schema: 'campaigns', table: 'objectives' })).toBe('campaigns.objectives')
    expect(relationsOf([])).toEqual([])
  })
})

describe('a filter a reader keeps with their settings', () => {
  const filter: Filter = {
    groups: [{ any: false, conditions: [{ column: 'name', op: 'eq', value: 'x' }] }],
  }

  test('is read as a widget’s filter is, and is nothing where it is not one', () => {
    expect(readFilter(filter)).toEqual(filter)
    expect(readFilter(null)).toBeNull()
    expect(readFilter({ groups: 'none' })).toBeNull()
    expect(
      readFilter({ groups: [{ any: false, conditions: [{ column: 'name', op: 'no' }] }] })
    ).toBeNull()
    // A condition follows as many relations as a widget's, and no more.
    const deep = (hops: number): unknown => ({
      column: 'tenants',
      op: 'has_any',
      value: null,
      ...(hops > 0 ? { where: deep(hops - 1) } : {}),
    })
    expect(readFilter({ groups: [{ any: false, conditions: [deep(3)] }] })).not.toBeNull()
    // What lies below the last relation is left out, as it is in a widget's filter.
    const far = readFilter({ groups: [{ any: false, conditions: [deep(4)] }] })
    expect(far?.groups[0]?.conditions[0]?.where?.where?.where?.where).toBeUndefined()
  })
})

describe('what a reader keeps beside a dashboard', () => {
  const scope: Filter = {
    groups: [{ any: false, conditions: [{ column: 'name', op: 'eq', value: 'x' }] }],
  }

  test('is how each widget is drawn and what narrows each relation, as far as they are choices', () => {
    expect(
      keptOf({
        widgets: { e4d1: { legend: false }, e4d2: { legend: 'no' }, e4d3: null },
        scopes: { 'campaigns.objectives': scope },
      })
    ).toEqual({ widgets: { e4d1: { legend: false } }, scopes: { 'campaigns.objectives': scope } })
  })

  test('is nothing, where nothing was kept or nothing of it is a choice', () => {
    expect(keptOf(null)).toEqual({})
    expect(keptOf({})).toEqual({})
    expect(keptOf({ widgets: [], scopes: 'none' })).toEqual({})
    // A scope that narrows nothing is no scope.
    expect(keptOf({ scopes: { 'campaigns.objectives': { groups: [] } } })).toEqual({})
    expect(keptOf({ scopes: { 'campaigns.objectives': { groups: 'none' } } })).toEqual({})
  })
})

describe('the draft a dashboard is changed from', () => {
  const row = (definition: unknown): DashboardRow => ({
    id: '6f1c',
    name: 'Northwind',
    notes: 'What the objectives come to.',
    shared_with: 'viewers',
    definition,
    created_by: 'alice@example.com',
    version: 3,
  })

  test('is nothing at all, for a dashboard that is not made yet', () => {
    expect(blankDraft()).toEqual({ name: '', notes: '', shared_with: null, widgets: [] })
  })

  test('is what was saved, read as the widgets it holds', () => {
    const draft = draftOf(row({ widgets: [widget(), { id: 'x', name: 'Odd' }] }))
    expect(draft).toMatchObject({
      name: 'Northwind',
      notes: 'What the objectives come to.',
      shared_with: 'viewers',
    })
    expect(draft?.widgets.map((one) => one.name)).toEqual(['Objectives', 'Odd'])
    // Notes that were never written are empty, not nothing.
    expect(draftOf({ ...row({ widgets: [] }), notes: null })?.notes).toBe('')
  })

  test('is nothing, where what was saved is not a list of widgets', () => {
    expect(draftOf(row({}))).toBeNull()
  })

  test('is saved as the widgets that were read, and those that could not be as they were', () => {
    const odd = { id: 'x', name: 'Odd' }
    const draft = draftOf(row({ widgets: [widget(), odd] }))!
    expect(definitionOf(draft)).toEqual({ widgets: [widget(), odd] })
  })
})

describe('what is wrong with a widget, or with a draft', () => {
  const stat = (over: Partial<Widget> = {}): Widget =>
    widget({
      kind: 'stat',
      metrics: [{ column: 'budget', aggregate: 'sum' }],
      ...over,
    })

  test('is a name, a relation, and what a stat adds up', () => {
    expect(problemOfWidget(widget())).toBeNull()
    expect(problemOfWidget(widget({ name: ' ' }))).toBe('Name the widget.')
    expect(problemOfWidget(widget({ relation: { schema: '', table: '' } }))).toBe(
      'Choose the relation the widget is drawn from.'
    )
    expect(problemOfWidget(stat({ metrics: [] }))).toBe('A stat adds up at least one thing.')
    expect(problemOfWidget(stat({ metrics: [{ aggregate: 'sum' }] }))).toBe(
      'Every sum, average, minimum and maximum is of a column.'
    )
    expect(
      problemOfWidget(
        stat({
          metrics: [
            { column: 'budget', aggregate: 'sum' },
            { column: 'budget', aggregate: 'sum' },
          ],
        })
      )
    ).toBe('Each metric is added up once.')
    // A count is of no column, and needs none.
    expect(problemOfWidget(stat({ metrics: [{ aggregate: 'count' }] }))).toBeNull()
  })

  test('is a column to group by for a chart, and one metric for a pie', () => {
    const chart = (over: Partial<Widget> = {}) =>
      widget({ kind: 'bar', metrics: [{ column: 'budget', aggregate: 'sum' }], ...over })
    expect(problemOfWidget(chart())).toBe('Choose the column the chart is grouped by.')
    expect(problemOfWidget(chart({ metrics: [] }))).toBe('A chart adds up at least one thing.')
    expect(problemOfWidget(chart({ category: { column: 'name' } }))).toBeNull()
    expect(
      problemOfWidget(
        chart({
          kind: 'pie',
          category: { column: 'name' },
          metrics: [{ column: 'budget', aggregate: 'sum' }, { aggregate: 'count' }],
        })
      )
    ).toBe('A pie is of one metric.')
  })

  test('is what another kind of widget does not hold, when a widget is turned to it', () => {
    const table = widget({
      columns: [{ column: 'name' }],
      sort: [{ column: 'name' }],
      limit: 20,
      metrics: [{ aggregate: 'count' }],
      category: { column: 'name' },
      series: { column: 'budget' },
    })
    // A stat holds what it adds up, and nothing else.
    expect(turnedTo(table, 'stat')).toEqual({
      id: table.id,
      name: table.name,
      kind: 'stat',
      relation: table.relation,
      metrics: [{ aggregate: 'count' }],
    })
    expect(Object.keys(turnedTo(table, 'stat')).sort()).toEqual([
      'id',
      'kind',
      'metrics',
      'name',
      'relation',
    ])
    // A chart holds what it is grouped by, what it adds up, and its order and bound.
    expect(Object.keys(turnedTo(table, 'bar')).sort()).toEqual([
      'category',
      'id',
      'kind',
      'limit',
      'metrics',
      'name',
      'relation',
      'series',
      'sort',
    ])
    expect(Object.keys(turnedTo(table, 'table')).sort()).toEqual([
      'columns',
      'id',
      'kind',
      'limit',
      'name',
      'relation',
      'sort',
    ])
  })

  test('is a card of words, which is drawn from no relation and narrowed by nothing', () => {
    const table = widget({ columns: [{ column: 'name' }], filter: { groups: [] }, limit: 20 })
    expect(turnedTo(table, 'text')).toEqual({ id: table.id, name: table.name, kind: 'text' })
  })

  test('is what each of the other kinds holds', () => {
    const full = widget({
      category: { column: 'name' },
      series: { column: 'budget' },
      metrics: [{ aggregate: 'count' }],
      sort: [{ column: 'name' }],
      columns: [{ column: 'name' }],
      limit: 5,
      stacked: true,
      horizontal: true,
      donut: true,
      trend: { column: 'starts_at', period: 'month' },
      body: 'x',
      link: { dashboard: '6f1c' },
      target: 1,
      at: { column: 'starts_at' },
      period: 'month',
      better: 'up',
      label: { column: 'name' },
      x: { column: 'budget' },
      y: { column: 'budget' },
      buckets: 5,
    })
    const keys = (kind: string) => Object.keys(turnedTo(full, kind)).sort()
    expect(keys('stat')).toEqual(['id', 'kind', 'metrics', 'name', 'relation', 'trend'])
    expect(keys('kpis')).toEqual(['id', 'kind', 'metrics', 'name', 'relation'])
    expect(keys('ratio')).toEqual(['id', 'kind', 'metrics', 'name', 'relation'])
    expect(keys('progress')).toEqual(['id', 'kind', 'metrics', 'name', 'relation', 'target'])
    expect(keys('change')).toEqual([
      'at',
      'better',
      'id',
      'kind',
      'metrics',
      'name',
      'period',
      'relation',
    ])
    expect(keys('table')).toEqual(['columns', 'id', 'kind', 'limit', 'name', 'relation', 'sort'])
    expect(keys('list')).toEqual(['at', 'id', 'kind', 'label', 'limit', 'name', 'relation'])
    expect(keys('bar')).toEqual([
      'category',
      'horizontal',
      'id',
      'kind',
      'limit',
      'metrics',
      'name',
      'relation',
      'series',
      'sort',
      'stacked',
    ])
    const grouped = [
      'category',
      'id',
      'kind',
      'limit',
      'metrics',
      'name',
      'relation',
      'series',
      'sort',
    ]
    expect(keys('line')).toEqual(grouped)
    expect(keys('area')).toEqual([...grouped, 'stacked'].sort())
    expect(keys('heatmap')).toEqual(grouped)
    expect(keys('pivot')).toEqual(grouped)
    expect(keys('pie')).toEqual([
      'category',
      'donut',
      'id',
      'kind',
      'limit',
      'metrics',
      'name',
      'relation',
      'sort',
    ])
    expect(keys('histogram')).toEqual(['buckets', 'id', 'kind', 'name', 'relation', 'x'])
    expect(keys('scatter')).toEqual([
      'id',
      'kind',
      'label',
      'limit',
      'name',
      'relation',
      'series',
      'x',
      'y',
    ])
    expect(keys('text')).toEqual(['body', 'id', 'kind', 'link', 'name'])
  })

  test('is a name for the dashboard, and what its widgets are short of', () => {
    const draft = (over: Partial<ReturnType<typeof blankDraft>> = {}) => ({
      ...blankDraft(),
      name: 'Northwind',
      ...over,
    })
    expect(problemOf(draft())).toBeNull()
    expect(problemOf(draft({ name: ' ' }))).toBe('Name the dashboard.')
    expect(problemOf(draft({ name: 'é'.repeat(65) }))).toBe(
      'A dashboard’s name is 128 bytes at most.'
    )
    expect(problemOf(draft({ notes: 'x'.repeat(1025) }))).toBe('The notes are 1,024 bytes at most.')
    expect(problemOf(draft({ widgets: readWidgets({ widgets: [widget({ name: '' })] })! }))).toBe(
      'The widget “”: Name the widget.'
    )
    const big = readWidgets({ widgets: [widget({ name: 'x'.repeat(300_000) })] })!
    expect(problemOf(draft({ widgets: big }))).toBe(
      'The widgets come to more than a dashboard holds.'
    )
  })

  test('is nothing where a widget that could not be read is kept as it is', () => {
    const draft = { ...blankDraft(), name: 'Northwind', widgets: readWidgets({ widgets: [42] })! }
    expect(problemOf(draft)).toBeNull()
  })
})

describe('what saving a draft says', () => {
  const saved = draftOf({
    id: '6f1c',
    name: 'Northwind',
    notes: 'What they come to.',
    shared_with: null,
    definition: { widgets: [widget(), widget({ id: 'e4d2', name: 'Odd', kind: 'stat' })] },
    created_by: 'alice@example.com',
    version: 1,
  })!
  const next = (over: Partial<typeof saved> = {}) => ({ ...saved, ...over })

  test('is that a dashboard is made, for one that is not saved yet', () => {
    expect(said(null, { ...blankDraft(), name: ' Northwind ', shared_with: 'viewers' })).toEqual([
      'A dashboard named Northwind is made, shared with viewers.',
    ])
    expect(said(null, { ...blankDraft(), name: 'Open', shared_with: 'public' })).toEqual([
      'A dashboard named Open is made, shared with everyone.',
    ])
  })

  test('is each widget a dashboard that is not saved yet is made with', () => {
    const made = {
      ...blankDraft(),
      name: 'Northwind',
      widgets: readWidgets({
        widgets: [widget(), widget({ id: 'e4d3', name: 'New', kind: 'stat' })],
      })!,
    }
    expect(said(null, made)).toEqual([
      'A dashboard named Northwind is made, shared with nobody.',
      'The widget “Objectives” is added.',
      'The widget “New” is added.',
    ])
  })

  test('is nothing, where nothing is changed', () => {
    expect(said(saved, next())).toEqual([])
    // Nor where only the spaces around what is written are changed.
    expect(said(saved, next({ name: ' Northwind ', notes: 'What they come to. ' }))).toEqual([])
  })

  test('is each thing that is changed, in its own line', () => {
    expect(said(saved, next({ name: 'Southwind', notes: '', shared_with: 'viewers' }))).toEqual([
      'It is named Southwind, not Northwind.',
      'Its notes are taken away.',
      'It is shared with viewers, not nobody.',
    ])
  })

  test('is the widgets that are added, changed and removed', () => {
    const added = readWidgets({ widgets: [widget({ id: 'e4d3', name: 'New' })] })![0]!
    const changed = readWidgets({ widgets: [widget({ name: 'Renamed' })] })![0]!
    const lines = said(saved, next({ widgets: [changed, added] }))
    expect(lines).toEqual([
      'The widget “Renamed” is changed.',
      'The widget “New” is added.',
      'The widget “Odd” is removed.',
    ])
  })

  test('is the removal of a widget that could not be read', () => {
    const odd = readWidgets({ widgets: [{ id: 'x', name: 'Odd' }] })!
    expect(said({ ...saved, widgets: odd }, next({ widgets: [] }))).toEqual([
      'The widget “Odd” is removed.',
    ])
  })
})

describe('who a dashboard may be shared with', () => {
  const role = (name: string, login = false): RoleInfo => ({ name, login }) as RoleInfo
  const roles = [
    role('alice@example.com', true),
    role('planners'),
    role('viewers'),
    role('platform_users'),
    role('pg_database_owner'),
  ]

  test('is nobody and the roles the reader is a member of', () => {
    expect(shareOptions(roles, 'alice@example.com', false, null)).toEqual([
      { value: '', label: 'Nobody — only its maker' },
      { value: 'planners', label: 'planners' },
      { value: 'viewers', label: 'viewers' },
    ])
  })

  test('is everyone as well, for an operator', () => {
    const options = shareOptions(roles, 'admin@example.com', true, null)
    expect(options.map((one) => one.value)).toEqual([
      '',
      'public',
      'alice@example.com',
      'planners',
      'viewers',
    ])
    expect(options[1]).toEqual({ value: 'public', label: 'Everyone' })
    expect(options[2]?.label).toBe('alice@example.com (a person)')
  })

  test('is a sharing the reader may no longer make, so that it is seen and may be taken away', () => {
    const options = shareOptions(roles, 'alice@example.com', false, 'gone')
    expect(options.at(-1)).toEqual({ value: 'gone', label: 'gone — you may not share with it now' })
  })
})

describe('what the builder makes', () => {
  test('is an id of its own for each widget', () => {
    const ids = Array.from({ length: 50 }, newId)
    expect(new Set(ids).size).toBe(50)
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)
  })

  test('is a widget with nothing chosen yet', () => {
    const blank = blankWidget()
    expect(blank).toMatchObject({ name: '', kind: 'table', relation: { schema: '', table: '' } })
    expect(problemOfWidget(blank)).toBe('Name the widget.')
  })

  test('is a filter of the relation’s own columns, and of no column of the rows it reaches', () => {
    const catalog = {
      tables: [
        { schema: 'campaigns', name: 'objectives' },
        { schema: 'campaigns', name: 'contracts' },
      ],
      columns: [
        { schema: 'campaigns', table: 'objectives', name: 'name', type: 'text', can_select: true },
        {
          schema: 'campaigns',
          table: 'objectives',
          name: 'contract_id',
          type: 'uuid',
          can_select: true,
        },
        { schema: 'campaigns', table: 'contracts', name: 'id', type: 'uuid', can_select: true },
        { schema: 'campaigns', table: 'contracts', name: 'label', type: 'text', can_select: true },
      ],
      relations: [
        {
          schema: 'campaigns',
          table: 'objectives',
          column: 'contract_id',
          target_schema: 'campaigns',
          target_table: 'contracts',
          target_column: 'id',
          on_delete: 'a',
        },
      ],
      constraints: [],
      indexes: [],
      joins: [],
    } as unknown as Catalog
    const table: Table = {
      ...objectives,
      columns: [
        column('name', { kind: 'text', column: { can_select: true, type: 'text' } }),
        column('contract_id', { kind: 'uuid', column: { can_select: true, type: 'uuid' } }),
      ],
      reaches: {
        contract_id: {
          kind: 'column',
          schema: 'campaigns',
          table: 'contracts',
          column: 'contract_id',
          target_column: 'id',
        },
      },
    }
    const fields = ownFields(table, catalog)
    const key = fields.find((one) => one.name === 'contract_id')!
    // The rows a key points at are still picked by name; nothing of theirs may be asked.
    expect(key.reach?.target).toEqual({ schema: 'campaigns', table: 'contracts', column: 'id' })
    expect(key.reach?.fields).toEqual([])
    expect(fields.find((one) => one.name === 'name')?.reach).toBeUndefined()
  })
})

describe('what a chart is drawn from', () => {
  const column = (name: string) => name
  const bar = (over: Partial<Widget> = {}): Widget =>
    widget({
      kind: 'bar',
      category: { column: 'currency' },
      metrics: [{ column: 'budget', aggregate: 'sum' }, { aggregate: 'count' }],
      ...over,
    })
  const groups = [
    { category: 'USD', sum_budget: '294600.00', count: 3 },
    { category: 'CAD', sum_budget: '105000.00', count: 1 },
    { category: 'EUR', sum_budget: null, count: 0 },
  ]

  test('is one row for each group, and one series for each metric', () => {
    expect(chartData(bar(), groups, column)).toEqual({
      rows: [
        { category: 'USD', sum_budget: 294600, count: 3 },
        { category: 'CAD', sum_budget: 105000, count: 1 },
        // What is not there is not a zero: a line passes over it.
        { category: 'EUR', sum_budget: null, count: 0 },
      ],
      series: [
        { key: 'sum_budget', label: 'Sum of budget' },
        { key: 'count', label: 'Rows' },
      ],
    })
  })

  test('is one row for each group and a series for each of its series, where it is split', () => {
    const split = bar({
      series: { column: 'region' },
      metrics: [{ column: 'budget', aggregate: 'sum' }],
    })
    const read = [
      { category: 'USD', series: 'West', sum_budget: '100.50' },
      { category: 'USD', series: 'East', sum_budget: '200' },
      { category: 'CAD', series: 'West', sum_budget: '50' },
    ]
    expect(chartData(split, read, column)).toEqual({
      rows: [
        { category: 'USD', 'West · sum_budget': 100.5, 'East · sum_budget': 200 },
        { category: 'CAD', 'West · sum_budget': 50, 'East · sum_budget': null },
      ],
      series: [
        { key: 'West · sum_budget', label: 'West' },
        { key: 'East · sum_budget', label: 'East' },
      ],
    })
  })

  test('is a slice for each group, of the one metric a pie is of', () => {
    const pie = bar({ kind: 'pie', metrics: [{ column: 'budget', aggregate: 'sum' }] })
    expect(chartData(pie, groups, column)).toEqual({
      rows: [
        { category: 'USD', value: 294600 },
        { category: 'CAD', value: 105000 },
        { category: 'EUR', value: null },
      ],
      series: [{ key: 'value', label: 'Sum of budget' }],
    })
  })
})

describe('what a histogram and a scatter plot are drawn from', () => {
  test('a histogram is a bar for each bucket, named by the values it holds', () => {
    expect(bucketData({ low: 0, high: 100, width: 25, counts: [3, 0, 1, 2] })).toEqual({
      rows: [
        { category: '0 – 25', value: 3 },
        { category: '25 – 50', value: 0 },
        { category: '50 – 75', value: 1 },
        { category: '75 – 100', value: 2 },
      ],
      series: [{ key: 'value', label: 'Rows' }],
    })
    // A column of one value is one bucket, which holds every row.
    expect(bucketData({ low: 7, high: 7, width: 0, counts: [5] }).rows).toEqual([
      { category: '7', value: 5 },
    ])
  })

  test('a scatter plot is a point for each row that has both of its numbers', () => {
    const plot = widget({
      kind: 'scatter',
      x: { column: 'cpm' },
      y: { column: 'budget' },
      label: { column: 'name' },
      series: { column: 'currency' },
    })
    const rows = [
      { cpm: '12.50', budget: '37500.00', name: 'Phoenix', currency: 'USD' },
      { cpm: '18', budget: null, name: 'Portland', currency: 'USD' },
      { cpm: null, budget: '100', name: 'None', currency: 'CAD' },
      { cpm: 9.75, budget: 2925, name: 'Colorado', currency: 'CAD' },
    ]
    expect(pointData(plot, rows)).toEqual([
      { name: 'USD', points: [{ x: 12.5, y: 37500, label: 'Phoenix' }] },
      { name: 'CAD', points: [{ x: 9.75, y: 2925, label: 'Colorado' }] },
    ])
  })
})

describe('the kinds of widget', () => {
  test('are each told of once, and hold what they are drawn from', () => {
    const names = kinds.map((one) => one.value)
    expect(new Set(names).size).toBe(names.length)
    for (const one of kinds) {
      expect(one.label.length, one.value).toBeGreaterThan(0)
      expect(one.span, one.value).toBeGreaterThanOrEqual(1)
      expect(one.span, one.value).toBeLessThanOrEqual(12)
      // What a kind holds is a part of a widget, and a chart is drawn from groups or rows.
      for (const held of one.holds) expect(parts, one.value).toContain(held)
      if (one.chart === 'grouped') expect(one.grouped, one.value).toBe(true)
    }
    // The sixteen kinds the interface draws.
    expect(names).toEqual([
      'stat',
      'kpis',
      'progress',
      'change',
      'ratio',
      'table',
      'list',
      'bar',
      'line',
      'area',
      'pie',
      'heatmap',
      'histogram',
      'scatter',
      'pivot',
      'text',
    ])
  })

  test('are what the model and the picker read: a kind the interface does not draw is none', () => {
    expect(isChart('bar')).toBe(true)
    expect(isChart('histogram')).toBe(true)
    expect(isChart('scatter')).toBe(true)
    expect(isChart('table')).toBe(false)
    expect(isGrouped('pivot')).toBe(true)
    expect(isGrouped('list')).toBe(false)
    expect(kindOf('stat')?.addsUp).toBe(true)
    expect(kindOf('table')?.addsUp).toBe(false)
    expect(kindOf('pie')?.mostMetrics).toBe(1)
    expect(kindOf('table')?.limit).toEqual({
      label: 'The most rows to read',
      usual: 100,
      most: 1000,
    })
    expect(kindOf('nothing of the sort')).toBeUndefined()
    // Every group of the picker is one a kind is listed under.
    expect(kindGroups.map((one) => one.group)).toEqual([
      'Numbers',
      'Rows',
      'Charts',
      'Tables',
      'Words',
    ])
    expect(kindGroups.flatMap((one) => one.items).length).toBe(kinds.length)
  })
})

describe('a second widget of the same kind', () => {
  test('is the first one, with an id and a name of its own', () => {
    const first = widget({
      name: 'Objectives',
      columns: [{ column: 'name' }],
      sort: [{ column: 'name' }],
      options: { legend: false },
    })
    const second = copyOf(first)
    expect(second).toEqual({ ...first, id: second.id, name: 'Objectives (copy)' })
    expect(second.id).not.toBe(first.id)
    // What is copied is a copy: the first is not changed by it.
    second.columns!.push({ column: 'budget' })
    expect(first.columns).toEqual([{ column: 'name' }])
  })

  test('is named nothing in particular, where the first is not named', () => {
    expect(copyOf(widget({ name: '  ' })).name).toBe('')
  })
})

describe('what a widget is drawn with', () => {
  test('is what is usual, where the widget says nothing', () => {
    expect(lookOf(widget())).toEqual(usual)
    expect(lookOf(widget({ options: {} }))).toEqual(usual)
    expect(lookOf(widget({ options: { legend: 'no' } as never }))).toEqual(usual)
  })

  test('is what the widget says, where it says', () => {
    expect(lookOf(widget({ options: { legend: false, tooltip: true } }))).toEqual({
      legend: false,
      grid: true,
      tooltip: true,
    })
  })

  test('is a choice of the reader’s own only where it differs from the widget', () => {
    const saved = lookOf(widget({ options: { legend: false } }))
    // A reader who asks for what the widget has asks for nothing of their own.
    expect(apart({ legend: false }, saved)).toEqual({})
    expect(apart({ legend: true, grid: true }, saved)).toEqual({ legend: true })
    // And what was saved is kept as a whole, for the builder writes the widget.
    expect(apart({ legend: false }, usual)).toEqual({ legend: false })
  })
})

describe('the draft the browser keeps beside a dashboard', () => {
  const kept = () => {
    const held = new Map<string, string>()
    return {
      getItem: (name: string) => held.get(name) ?? null,
      setItem: (name: string, value: string) => void held.set(name, value),
      removeItem: (name: string) => void held.delete(name),
      held,
    }
  }
  const draft = (): Draft => ({
    name: 'Northwind',
    notes: 'What the objectives come to.',
    shared_with: 'viewers',
    widgets: [
      drawnOf(widget(), 0),
      { key: '1', name: 'Odd', widget: null, raw: { id: 'x', name: 'Odd' } },
    ],
  })

  test('is read back as it was kept, under the version it was made from', () => {
    const store = kept()
    keepDraft('6f1c', 3, draft(), store)
    expect(keptDraft('6f1c', 3, store)).toEqual(draft())
    // A widget that could not be read is kept as it was saved.
    expect(keptDraft('6f1c', 3, store)?.widgets[1]?.raw).toEqual({ id: 'x', name: 'Odd' })
  })

  test('is nothing, where the dashboard has been saved since or is another one', () => {
    const store = kept()
    keepDraft('6f1c', 3, draft(), store)
    expect(keptDraft('6f1c', 4, store)).toBeNull()
    // What could not be read is forgotten, and is not met again.
    expect(store.held.size).toBe(0)
    keepDraft('6f1c', 3, draft(), store)
    expect(keptDraft('another', 3, store)).toBeNull()
    expect(keptDraft(null, null, store)).toBeNull()
  })

  test('is nothing, where what was kept is not a draft', () => {
    const store = kept()
    store.setItem('platform.draft.6f1c', '{not json')
    expect(keptDraft('6f1c', 3, store)).toBeNull()
    store.setItem('platform.draft.6f1c', JSON.stringify({ base: 3, draft: { name: 42 } }))
    expect(keptDraft('6f1c', 3, store)).toBeNull()
    // A draft of widgets is one that holds a list of them.
    store.setItem(
      'platform.draft.6f1c',
      JSON.stringify({ base: 3, draft: { name: 'A', notes: '', shared_with: null, widgets: {} } })
    )
    expect(keptDraft('6f1c', 3, store)).toBeNull()
  })

  test('is kept for a dashboard that is not made yet, and is forgotten on request', () => {
    const store = kept()
    keepDraft(null, null, draft(), store)
    expect(keptDraft(null, null, store)).toEqual(draft())
    forgetDraft(null, store)
    expect(keptDraft(null, null, store)).toBeNull()
    // Nothing is kept, and nothing is lost, where there is nowhere to keep it.
    expect(keptDraft('6f1c', 3, null)).toBeNull()
    expect(() => keepDraft('6f1c', 3, draft(), null)).not.toThrow()
    expect(() => forgetDraft('6f1c', null)).not.toThrow()
  })
})

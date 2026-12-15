import {
  Box,
  Button,
  Checkbox,
  Group,
  MultiSelect,
  NumberInput,
  Select,
  Stack,
  Text,
  Textarea,
  TextInput,
} from '@mantine/core'
import { type Aggregate, aggregates, type Period, periods, type TableColumn } from '@platform/core'
import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { nameOf, schemasOf } from '../app/names.ts'
import { readable, type Table, useTable } from '../data/table.ts'
import type { Field } from '../data/records.ts'
import { FilterButton } from '../data/toolbar/FilterButton.tsx'
import { useSession } from '../session/session.ts'
import { DangerButton, DangerIcon, ToolButton } from '../ui/controls.tsx'
import { DialogActions, Sheet } from '../ui/Overlay.tsx'
import { Loaded } from '../ui/Page.tsx'
import {
  blankWidget,
  isGrouped,
  metricLabel,
  ownFields,
  problemOfWidget,
  type Relation as RelationRef,
  turnedTo,
  type Widget,
  type WidgetMetric,
} from './model.ts'
import { useDashboards } from './read.ts'

/** The kinds of widget the builder makes, and what each is. */
const kinds = [
  { value: 'stat', label: 'Stat — what something comes to', group: 'Numbers' },
  { value: 'kpis', label: 'KPI row — several numbers, each of its own rows', group: 'Numbers' },
  { value: 'progress', label: 'Progress — how near a target it is', group: 'Numbers' },
  { value: 'change', label: 'Change — this period against the one before', group: 'Numbers' },
  { value: 'ratio', label: 'Ratio — one number as a share of another', group: 'Numbers' },
  { value: 'table', label: 'Table — the rows themselves', group: 'Rows' },
  { value: 'list', label: 'Recent — the newest rows, one line each', group: 'Rows' },
  { value: 'bar', label: 'Bar — a bar for each group', group: 'Charts' },
  { value: 'line', label: 'Line — a line through the groups', group: 'Charts' },
  { value: 'area', label: 'Area — a line with the ground under it', group: 'Charts' },
  { value: 'pie', label: 'Pie — a slice for each group', group: 'Charts' },
  { value: 'heatmap', label: 'Heatmap — a shade for each group and series', group: 'Charts' },
  { value: 'histogram', label: 'Histogram — how a number is spread', group: 'Charts' },
  { value: 'scatter', label: 'Scatter — a point for each row', group: 'Charts' },
  { value: 'pivot', label: 'Pivot — the groups as a table of series', group: 'Tables' },
  { value: 'text', label: 'Text — words, and a link', group: 'Words' },
]
// A kind is told which group it stands under by the group it is listed in, and carries
// nothing of the group itself: a choice that says it is a group is read as a group.
const kindGroups = [...new Set(kinds.map((one) => one.group))].map((group) => ({
  group,
  items: kinds.filter((one) => one.group === group).map(({ value, label }) => ({ value, label })),
}))

/** What each aggregate asks of a column, in words. */
const aggregateWords: Record<Aggregate, string> = {
  count: 'Count of rows',
  sum: 'Sum',
  avg: 'Average',
  min: 'Minimum',
  max: 'Maximum',
}

/** How a number that is usual is said, in the words of a description. */
const usualWords: Record<number, string> = {
  10: 'Ten',
  100: 'A hundred',
  500: 'Five hundred',
  2000: 'Two thousand',
}

/** What each kind that reads a number of rows or groups is given, and the most it may ask for. */
const limits: Record<string, { label: string; usual: number; most: number }> = {
  table: { label: 'The most rows to read', usual: 100, most: 1000 },
  list: { label: 'The most rows to read', usual: 10, most: 100 },
  scatter: { label: 'The most points to read', usual: 500, most: 2000 },
}
const groupedLimit = { label: 'The most groups to read', usual: 500, most: 1000 }

/** Whether a kind of widget adds up metrics. */
const addsUp = (kind: string) =>
  ['stat', 'kpis', 'progress', 'change', 'ratio'].includes(kind) || isGrouped(kind)

/** The most metrics a kind has room for, where it has room for no more. */
const mostMetrics: Record<string, number> = {
  pie: 1,
  heatmap: 1,
  pivot: 1,
  progress: 1,
  change: 1,
  ratio: 2,
}

/** The periods a moment may be counted by, as a Select reads them. */
const periodOptions = periods.map((one) => ({
  value: one,
  label: one.charAt(0).toUpperCase() + one.slice(1),
}))

/** The columns of a relation a widget may choose from, as a Select reads them. */
const options = (columns: TableColumn[]) => columns.map((c) => ({ value: c.name, label: c.label }))

/**
 * The settings of one widget: what it is called, what it is drawn from, and what it shows.
 * The widget is changed here and nowhere else: what is done with it is the builder's, which
 * holds it until the dashboard is saved.
 */
export function WidgetSheet(props: {
  /** The widget being changed, or nothing where a new one is being made. */
  widget: Widget | null
  onDone: (widget: Widget) => void
  onRemove?: () => void
  onClose: () => void
}) {
  const [working, setWorking] = useState<Widget>(() => props.widget ?? blankWidget())
  const set = (patch: Partial<Widget>) => setWorking((was) => ({ ...was, ...patch }))
  const problem = problemOfWidget(working)
  const limit = limits[working.kind] ?? (isGrouped(working.kind) ? groupedLimit : null)
  return (
    <Sheet
      title={props.widget ? 'Widget settings' : 'New widget'}
      description="What the widget is called, what it is drawn from, and what it shows. Nothing is saved until the dashboard is."
      onClose={props.onClose}
      size="lg"
    >
      <Stack gap="sm">
        <TextInput
          label="Name"
          required
          data-autofocus
          value={working.name}
          onChange={(event) => set({ name: event.currentTarget.value })}
        />
        <Select
          label="Kind"
          data={kindGroups}
          allowDeselect={false}
          value={kinds.some((one) => one.value === working.kind) ? working.kind : null}
          onChange={(kind) => kind && setWorking((was) => turnedTo(was, kind))}
        />
        {working.kind === 'text' ? (
          <Words widget={working} onChange={set} />
        ) : (
          <Relation widget={working} onChange={set} />
        )}
        {limit && (
          <NumberInput
            label={limit.label}
            description={`${usualWords[limit.usual]}, where it is not said.`}
            min={1}
            max={limit.most}
            value={working.limit ?? ''}
            onChange={(asked) => set({ limit: typeof asked === 'number' ? asked : undefined })}
          />
        )}
        <NumberInput
          label="Width, of the twelve columns"
          description="Each kind is drawn as wide as it is usually read, where it is not said."
          min={1}
          max={12}
          value={working.span ?? ''}
          onChange={(span) => set({ span: typeof span === 'number' ? span : undefined })}
        />
        {problem && (
          <Text size="sm" c="red" role="status">
            {problem}
          </Text>
        )}
        <Group justify="space-between" align="flex-end">
          {props.onRemove && <DangerButton onClick={props.onRemove}>Remove widget</DangerButton>}
          <Box ml="auto">
            <DialogActions onClose={props.onClose}>
              <Button
                disabled={!!problem}
                onClick={() => props.onDone({ ...working, name: working.name.trim() })}
              >
                Done
              </Button>
            </DialogActions>
          </Box>
        </Group>
      </Stack>
    </Sheet>
  )
}

/** The two names of a relation, as the catalog says the reader may read it. */
function RelationNames({
  relation,
  onChange,
}: {
  relation: RelationRef
  onChange: (next: RelationRef) => void
}) {
  const { catalog, presentations } = useSession()
  const { schema, table } = relation
  const schemas = schemasOf(catalog).filter((one) =>
    catalog.tables.some((t) => t.schema === one.name && t.can_select && !t.system)
  )
  const relations = catalog.tables.filter((t) => t.schema === schema && t.can_select && !t.system)
  return (
    <Group grow align="flex-start">
      <Select
        label="Schema"
        searchable
        allowDeselect={false}
        data={schemas.map((one) => ({ value: one.name, label: nameOf(presentations, one.name) }))}
        value={schema || null}
        onChange={(next) => next && onChange({ schema: next, table: '' })}
      />
      <Select
        label="Relation"
        searchable
        allowDeselect={false}
        disabled={!schema}
        data={relations.map((one) => ({
          value: one.name,
          label: nameOf(presentations, schema, one.name),
        }))}
        value={table || null}
        onChange={(next) => next && onChange({ schema, table: next })}
      />
    </Group>
  )
}

/**
 * The relation a widget is drawn from, and what is asked of it. The catalog says what the
 * reader may read: a relation they may not read is not offered, and one they may no longer
 * read is kept as the widget has it until they choose another.
 */
function Relation({
  widget,
  onChange,
}: {
  widget: Widget
  onChange: (patch: Partial<Widget>) => void
}) {
  const relation = widget.relation ?? { schema: '', table: '' }
  // What was asked of the relation before is not asked of this one: the filter, the columns,
  // the grouping, the metrics, the moments and the numbers name columns of the other.
  const choose = (next: RelationRef) =>
    onChange({
      relation: next,
      filter: undefined,
      category: undefined,
      series: undefined,
      columns: undefined,
      metrics: undefined,
      sort: undefined,
      trend: undefined,
      at: undefined,
      label: undefined,
      x: undefined,
      y: undefined,
    })
  return (
    <Stack gap="sm">
      <RelationNames relation={relation} onChange={choose} />
      {relation.schema && relation.table && <Fields widget={widget} onChange={onChange} />}
    </Stack>
  )
}

/** One column of a relation, as the widget names it. */
function Named({
  label,
  description,
  columns,
  value,
  onChange,
}: {
  label: string
  description?: string
  columns: TableColumn[]
  value?: { column: string } | null
  onChange: (next: { column: string } | undefined) => void
}) {
  return (
    <Select
      label={label}
      description={description}
      searchable
      clearable
      data={options(columns)}
      value={value?.column ?? null}
      onChange={(next) => onChange(next ? { column: next } : undefined)}
    />
  )
}

/** What is asked of the relation: the filter every widget may have, and what its kind adds. */
function Fields({
  widget,
  onChange,
}: {
  widget: Widget
  onChange: (patch: Partial<Widget>) => void
}) {
  const { catalog } = useSession()
  const read = useTable(widget.relation!.schema, widget.relation!.table)
  return (
    <Loaded query={read}>
      {(table) => {
        const fields = ownFields(table, catalog)
        const all = readable(table)
        const numbers = all.filter((c) => c.kind === 'integer' || c.kind === 'number')
        const moments = all.filter((c) => c.kind === 'date' || c.kind === 'moment')
        const kind = widget.kind
        const metrics = widget.metrics ?? []
        const setMetrics = (next: WidgetMetric[]) => onChange({ metrics: next })
        return (
          <Stack gap="sm">
            <FilterButton
              fields={fields}
              filter={widget.filter ?? { groups: [] }}
              onChange={(filter) => onChange({ filter: filter.groups.length ? filter : undefined })}
            />
            {isGrouped(kind) && (
              <Grouping
                table={table}
                widget={widget}
                onChange={onChange}
                split={kind === 'heatmap' || kind === 'pivot'}
              />
            )}
            {kind === 'table' && <Columns table={table} widget={widget} onChange={onChange} />}
            {addsUp(kind) && (
              <Metrics
                table={table}
                fields={fields}
                metrics={metrics}
                most={mostMetrics[kind]}
                // A number of a KPI row, and each side of a ratio, may be of rows of its own.
                narrowed={kind === 'kpis' || kind === 'ratio'}
                onChange={setMetrics}
              />
            )}
            {kind === 'stat' && (
              <Group grow align="flex-start">
                <Named
                  label="A line behind the number"
                  description="Optional: a column of moments."
                  columns={moments}
                  value={widget.trend}
                  onChange={(trend) =>
                    onChange({
                      trend: trend
                        ? { ...trend, period: widget.trend?.period ?? 'month' }
                        : undefined,
                    })
                  }
                />
                {widget.trend && (
                  <Select
                    label="Counted by"
                    allowDeselect={false}
                    data={periodOptions}
                    value={widget.trend.period}
                    onChange={(period) =>
                      period &&
                      onChange({
                        trend: { column: widget.trend!.column, period: period as Period },
                      })
                    }
                  />
                )}
              </Group>
            )}
            {kind === 'progress' && (
              <NumberInput
                label="Target"
                description="What it is measured against."
                min={0}
                allowDecimal
                value={widget.target ?? ''}
                onChange={(target) =>
                  onChange({ target: typeof target === 'number' ? target : undefined })
                }
              />
            )}
            {kind === 'change' && (
              <Group grow align="flex-start">
                <Named
                  label="Since"
                  description="A column of moments."
                  columns={moments}
                  value={widget.at}
                  onChange={(at) => onChange({ at })}
                />
                <Select
                  label="Period"
                  allowDeselect={false}
                  data={periodOptions}
                  value={widget.period ?? 'month'}
                  onChange={(period) => period && onChange({ period: period as Period })}
                />
                <Select
                  label="Which way is better"
                  allowDeselect={false}
                  data={[
                    { value: 'up', label: 'More is better' },
                    { value: 'down', label: 'Less is better' },
                  ]}
                  value={widget.better ?? 'up'}
                  onChange={(better) => better && onChange({ better: better as 'up' | 'down' })}
                />
              </Group>
            )}
            {kind === 'list' && (
              <Group grow align="flex-start">
                <Named
                  label="Newest first by"
                  description="A column of moments."
                  columns={moments}
                  value={widget.at}
                  onChange={(at) => onChange({ at })}
                />
                <Named
                  label="Each row named by"
                  columns={all}
                  value={widget.label}
                  onChange={(label) => onChange({ label })}
                />
              </Group>
            )}
            {(kind === 'bar' || kind === 'area' || kind === 'pie') && (
              <Group gap="lg">
                {(kind === 'bar' || kind === 'area') && (
                  <Checkbox
                    label="Stacked"
                    checked={!!widget.stacked}
                    onChange={(event) =>
                      onChange({ stacked: event.currentTarget.checked || undefined })
                    }
                  />
                )}
                {kind === 'bar' && (
                  <Checkbox
                    label="Bars run across"
                    checked={!!widget.horizontal}
                    onChange={(event) =>
                      onChange({ horizontal: event.currentTarget.checked || undefined })
                    }
                  />
                )}
                {kind === 'pie' && (
                  <Checkbox
                    label="Drawn as a ring"
                    checked={!!widget.donut}
                    onChange={(event) =>
                      onChange({ donut: event.currentTarget.checked || undefined })
                    }
                  />
                )}
              </Group>
            )}
            {kind === 'histogram' && (
              <Group grow align="flex-start">
                <Named
                  label="Values of"
                  description="A column of numbers."
                  columns={numbers}
                  value={widget.x}
                  onChange={(x) => onChange({ x })}
                />
                <NumberInput
                  label="Buckets"
                  description="Ten, where it is not said."
                  min={2}
                  max={50}
                  value={widget.buckets ?? ''}
                  onChange={(buckets) =>
                    onChange({ buckets: typeof buckets === 'number' ? buckets : undefined })
                  }
                />
              </Group>
            )}
            {kind === 'scatter' && (
              <>
                <Group grow align="flex-start">
                  <Named
                    label="Along the bottom"
                    description="A column of numbers."
                    columns={numbers}
                    value={widget.x}
                    onChange={(x) => onChange({ x })}
                  />
                  <Named
                    label="Up the side"
                    description="A column of numbers."
                    columns={numbers}
                    value={widget.y}
                    onChange={(y) => onChange({ y })}
                  />
                </Group>
                <Group grow align="flex-start">
                  <Named
                    label="Each point named by"
                    description="Optional."
                    columns={all}
                    value={widget.label}
                    onChange={(label) => onChange({ label })}
                  />
                  <Named
                    label="Split into series by"
                    description="Optional."
                    columns={all}
                    value={widget.series}
                    onChange={(series) => onChange({ series })}
                  />
                </Group>
              </>
            )}
          </Stack>
        )
      }}
    </Loaded>
  )
}

/** What a card of words says, and where it leads. */
function Words({
  widget,
  onChange,
}: {
  widget: Widget
  onChange: (patch: Partial<Widget>) => void
}) {
  const dashboards = useDashboards()
  const link = widget.link
  const leads = link?.relation ? 'relation' : link?.dashboard ? 'dashboard' : ''
  const choose = (next: string) =>
    onChange({
      link:
        next === 'relation'
          ? { ...link, relation: { schema: '', table: '' }, dashboard: undefined }
          : next === 'dashboard'
            ? { ...link, relation: undefined, dashboard: '' }
            : undefined,
    })
  return (
    <Stack gap="sm">
      <Textarea
        label="What it says"
        required
        autosize
        minRows={3}
        value={widget.body ?? ''}
        onChange={(event) => onChange({ body: event.currentTarget.value })}
      />
      <Select
        label="Leads to"
        allowDeselect={false}
        data={[
          { value: '', label: 'Nothing' },
          { value: 'relation', label: 'A relation' },
          { value: 'dashboard', label: 'Another dashboard' },
        ]}
        value={leads}
        onChange={(next) => choose(next ?? '')}
      />
      {leads === 'relation' && (
        <RelationNames
          relation={link?.relation ?? { schema: '', table: '' }}
          onChange={(relation) => onChange({ link: { ...link, relation } })}
        />
      )}
      {leads === 'dashboard' && (
        <Select
          label="Dashboard"
          searchable
          allowDeselect={false}
          data={(dashboards.data ?? []).map((one) => ({ value: one.id, label: one.name }))}
          value={link?.dashboard || null}
          onChange={(dashboard) => dashboard && onChange({ link: { ...link, dashboard } })}
        />
      )}
      {leads && (
        <TextInput
          label="Link text"
          description="What the link says; the name of the relation or dashboard, where it is left out."
          value={link?.label ?? ''}
          onChange={(event) => onChange({ link: { ...link, label: event.currentTarget.value } })}
        />
      )}
    </Stack>
  )
}

/**
 * What a chart is grouped by: the column its groups are named by, the column that splits
 * each group into series, and the order the groups are drawn in — by their names, or by
 * what one of the metrics comes to.
 */
function Grouping({
  table,
  widget,
  onChange,
  split,
}: {
  table: Table
  widget: Widget
  onChange: (patch: Partial<Widget>) => void
  /** Whether the groups must be split into series, as a heatmap and a pivot table are. */
  split: boolean
}) {
  const all = readable(table)
  const metrics = widget.metrics ?? []
  const column = (name: string) => all.find((c) => c.name === name)?.label ?? name
  const [first, ...rest] = widget.sort ?? []
  const by =
    first?.metric !== undefined
      ? `metric:${first.metric}`
      : first?.column && first.column === widget.category?.column
        ? 'category'
        : first?.column && first.column === widget.series?.column
          ? 'series'
          : ''
  const order = (next: string, descending = first?.descending) => {
    const one = next.startsWith('metric:')
      ? { metric: Number(next.slice(7)) }
      : next === 'category'
        ? { column: widget.category?.column }
        : next === 'series'
          ? { column: widget.series?.column }
          : undefined
    onChange({ sort: one ? [{ ...one, descending }, ...rest] : rest.length ? rest : undefined })
  }
  return (
    <Stack gap="xs">
      <Group grow align="flex-start">
        <Select
          label="Grouped by"
          searchable
          data={options(all)}
          value={widget.category?.column ?? null}
          onChange={(next) => onChange({ category: next ? { column: next } : undefined })}
        />
        <Select
          label="Split into series by"
          description={split ? undefined : 'Optional.'}
          searchable
          allowDeselect={false}
          data={split ? options(all) : [{ value: '', label: 'Not split' }, ...options(all)]}
          value={widget.series?.column ?? ''}
          onChange={(next) => onChange({ series: next ? { column: next } : undefined })}
        />
      </Group>
      <Order
        options={[
          { value: '', label: 'As the groups are named' },
          { value: 'category', label: 'The group' },
          ...(widget.series?.column ? [{ value: 'series', label: 'The series' }] : []),
          ...metrics.map((metric, at) => ({
            value: `metric:${at}`,
            label: metricLabel(metric, column),
          })),
        ]}
        value={by}
        descending={first?.descending}
        onChange={order}
      />
    </Stack>
  )
}

/** What a stat or a chart adds up: each metric, the column it is of, the aggregate that asks, and what narrows it. */
function Metrics({
  table,
  fields,
  metrics,
  most,
  narrowed,
  onChange,
}: {
  table: Table
  fields: Field[]
  metrics: WidgetMetric[]
  /** The most metrics there may be, where a kind has room for no more. */
  most?: number
  /** Whether each metric may be narrowed to rows of its own. */
  narrowed: boolean
  onChange: (metrics: WidgetMetric[]) => void
}) {
  const numbers = readable(table).filter((c) => c.kind === 'integer' || c.kind === 'number')
  const change = (at: number, patch: Partial<WidgetMetric>) =>
    onChange(metrics.map((one, i) => (i === at ? { ...one, ...patch } : one)))
  return (
    <Stack gap="xs">
      <Text size="sm" fw={500}>
        What it adds up
      </Text>
      {metrics.map((metric, at) => (
        <Group key={`${at}:${metric.aggregate}:${metric.column ?? ''}`} gap="xs" wrap="nowrap">
          <Select
            aria-label="Aggregate"
            allowDeselect={false}
            data={aggregates.map((one) => ({ value: one, label: aggregateWords[one] }))}
            value={metric.aggregate}
            onChange={(aggregate) =>
              aggregate &&
              change(at, {
                aggregate: aggregate as Aggregate,
                ...(aggregate === 'count' ? { column: undefined } : {}),
              })
            }
          />
          <Select
            aria-label="Column"
            searchable
            allowDeselect={false}
            disabled={metric.aggregate === 'count'}
            placeholder="Every row"
            data={numbers.map((c) => ({ value: c.name, label: c.label }))}
            value={metric.column ?? null}
            onChange={(column) => change(at, { column: column ?? undefined })}
          />
          {narrowed && (
            <FilterButton
              label="Narrow"
              fields={fields}
              filter={metric.filter ?? { groups: [] }}
              onChange={(filter) =>
                change(at, { filter: filter.groups.length ? filter : undefined })
              }
            />
          )}
          <DangerIcon
            aria-label={`Remove the metric ${aggregateWords[metric.aggregate]}`}
            onClick={() => onChange(metrics.filter((_, i) => i !== at))}
          >
            <Trash2 size={14} />
          </DangerIcon>
        </Group>
      ))}
      {metrics.length < (most ?? Number.POSITIVE_INFINITY) && (
        <ToolButton
          variant="subtle"
          leftSection={<Plus size={12} />}
          w="fit-content"
          onClick={() => onChange([...metrics, { aggregate: 'count' }])}
        >
          Metric
        </ToolButton>
      )}
    </Stack>
  )
}

/** What a table shows: its columns, and the column it is ordered by. */
function Columns({
  table,
  widget,
  onChange,
}: {
  table: Table
  widget: Widget
  onChange: (patch: Partial<Widget>) => void
}) {
  const all = readable(table)
  const [first, ...rest] = widget.sort ?? []
  const order = (column: string, descending = first?.descending) =>
    onChange({ sort: column ? [{ column, descending }, ...rest] : rest.length ? rest : undefined })
  return (
    <Stack gap="xs">
      <MultiSelect
        label="Columns"
        description="None chosen shows every column a list shows."
        searchable
        data={options(all)}
        value={widget.columns?.map((one) => one.column) ?? []}
        onChange={(columns) =>
          onChange({ columns: columns.length ? columns.map((column) => ({ column })) : undefined })
        }
      />
      <Order
        options={[
          { value: '', label: 'As the relation is ordered' },
          ...all.map((c) => ({ value: c.name, label: c.label })),
        ]}
        value={first?.column ?? ''}
        descending={first?.descending}
        onChange={order}
      />
    </Stack>
  )
}

/** The order of what is drawn: what it is ordered by, and which way. */
function Order({
  options: by,
  value,
  descending,
  onChange,
}: {
  options: { value: string; label: string }[]
  value: string
  descending?: boolean
  onChange: (by: string, descending?: boolean) => void
}) {
  return (
    <Group align="flex-end" gap="sm" wrap="nowrap">
      <Select
        label="Order by"
        searchable
        allowDeselect={false}
        data={by}
        value={value}
        onChange={(next) => onChange(next ?? '')}
      />
      <Checkbox
        label="Descending"
        disabled={!value}
        checked={!!descending}
        onChange={(event) => onChange(value, event.currentTarget.checked)}
      />
    </Group>
  )
}

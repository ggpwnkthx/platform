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
  TextInput,
} from '@mantine/core'
import { type Aggregate, aggregates, type Metric } from '@platform/core'
import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { nameOf, schemasOf } from '../app/names.ts'
import { readable, type Table, useTable } from '../data/table.ts'
import { FilterButton } from '../data/toolbar/FilterButton.tsx'
import { useSession } from '../session/session.ts'
import { DangerButton, DangerIcon, ToolButton } from '../ui/controls.tsx'
import { DialogActions, Sheet } from '../ui/Overlay.tsx'
import { Loaded } from '../ui/Page.tsx'
import {
  blankWidget,
  isChart,
  metricLabel,
  ownFields,
  problemOfWidget,
  turnedTo,
  type Widget,
} from './model.ts'

/** The kinds of widget the builder makes, and what each is. */
const kinds = [
  { value: 'stat', label: 'Stat — what something comes to' },
  { value: 'table', label: 'Table — the rows themselves' },
  { value: 'bar', label: 'Bar — a bar for each group' },
  { value: 'line', label: 'Line — a line through the groups' },
  { value: 'area', label: 'Area — a line with the ground under it' },
  { value: 'pie', label: 'Pie — a slice for each group' },
]

/** What each aggregate asks of a column, in words. */
const aggregateWords: Record<Aggregate, string> = {
  count: 'Count of rows',
  sum: 'Sum',
  avg: 'Average',
  min: 'Minimum',
  max: 'Maximum',
}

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
  const chart = isChart(working.kind)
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
          data={kinds}
          allowDeselect={false}
          value={kinds.some((one) => one.value === working.kind) ? working.kind : null}
          onChange={(kind) => kind && setWorking((was) => turnedTo(was, kind))}
        />
        <Relation widget={working} onChange={set} />
        {(working.kind === 'table' || chart) && (
          <NumberInput
            label={chart ? 'The most groups to read' : 'The most rows to read'}
            description={
              chart ? 'Five hundred, where it is not said.' : 'A hundred, where it is not said.'
            }
            min={1}
            max={1000}
            value={working.limit ?? ''}
            onChange={(limit) => set({ limit: typeof limit === 'number' ? limit : undefined })}
          />
        )}
        <NumberInput
          label="Width, of the twelve columns"
          description="A stat is drawn a third of the page wide, a chart a half and a table the whole of it, where it is not said."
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
  const { catalog, presentations } = useSession()
  const { schema, table } = widget.relation
  const schemas = schemasOf(catalog).filter((one) =>
    catalog.tables.some((t) => t.schema === one.name && t.can_select && !t.system)
  )
  const relations = catalog.tables.filter((t) => t.schema === schema && t.can_select && !t.system)
  // What was asked of the relation before is not asked of this one: the filter, the columns,
  // the grouping, the metrics and the order name columns of the other.
  const choose = (next: { schema: string; table: string }) =>
    onChange({
      relation: next,
      filter: undefined,
      category: undefined,
      series: undefined,
      columns: undefined,
      metrics: undefined,
      sort: undefined,
    })
  return (
    <Stack gap="sm">
      <Group grow align="flex-start">
        <Select
          label="Schema"
          searchable
          allowDeselect={false}
          data={schemas.map((one) => ({ value: one.name, label: nameOf(presentations, one.name) }))}
          value={schema || null}
          onChange={(next) => next && choose({ schema: next, table: '' })}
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
          onChange={(next) => next && choose({ schema, table: next })}
        />
      </Group>
      {schema && table && <Fields widget={widget} onChange={onChange} />}
    </Stack>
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
  const read = useTable(widget.relation.schema, widget.relation.table)
  const chart = isChart(widget.kind)
  return (
    <Loaded query={read}>
      {(table) => (
        <Stack gap="sm">
          <FilterButton
            fields={ownFields(table, catalog)}
            filter={widget.filter ?? { groups: [] }}
            onChange={(filter) => onChange({ filter: filter.groups.length ? filter : undefined })}
          />
          {chart && <Grouping table={table} widget={widget} onChange={onChange} />}
          {widget.kind === 'table' && <Columns table={table} widget={widget} onChange={onChange} />}
          {(widget.kind === 'stat' || chart) && (
            <Metrics
              table={table}
              metrics={widget.metrics ?? []}
              // A pie is of one metric, and has room for no more.
              most={widget.kind === 'pie' ? 1 : undefined}
              onChange={(metrics) => onChange({ metrics })}
            />
          )}
        </Stack>
      )}
    </Loaded>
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
}: {
  table: Table
  widget: Widget
  onChange: (patch: Partial<Widget>) => void
}) {
  const all = readable(table)
  const options = all.map((c) => ({ value: c.name, label: c.label }))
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
          data={options}
          value={widget.category?.column ?? null}
          onChange={(next) => onChange({ category: next ? { column: next } : undefined })}
        />
        <Select
          label="Split into series by"
          description="Optional."
          searchable
          allowDeselect={false}
          data={[{ value: '', label: 'Not split' }, ...options]}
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

/** What a stat or a chart adds up: each metric, the column it is of, and the aggregate that asks. */
function Metrics({
  table,
  metrics,
  most,
  onChange,
}: {
  table: Table
  metrics: Metric[]
  /** The most metrics there may be, where a kind has room for no more. */
  most?: number
  onChange: (metrics: Metric[]) => void
}) {
  const numbers = readable(table).filter((c) => c.kind === 'integer' || c.kind === 'number')
  const change = (at: number, patch: Partial<Metric>) =>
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
        data={all.map((c) => ({ value: c.name, label: c.label }))}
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
  options,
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
        data={options}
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

import { Box, Checkbox, Group, Menu, ScrollArea, Text } from '@mantine/core'
import { namesOf, type TableColumn } from '@platform/core'
import {
  ArrowDownAZ,
  ArrowUpAZ,
  Braces,
  Calendar,
  CalendarClock,
  Clock,
  Filter as FilterIcon,
  Hash,
  Link2,
  List,
  Lock,
  ToggleLeft,
  X,
} from 'lucide-react'
import { type ReactNode, useMemo } from 'react'
import { useRead } from '../../app/read.ts'
import { control } from '../../ui/controls.tsx'
import type { ColumnHead } from '../../ui/RowGrid.tsx'
import type { Asked } from '../rows.ts'
import { groupsOf } from '../rows.ts'
import type { Table } from '../table.ts'
import type { Filter } from '@platform/core'
import { askedOf } from './filter.ts'
import { Waiting } from '../../ui/Page.tsx'
import { useClose } from '../../ui/RowGrid.tsx'

/** The kinds a column is written in a cell as: everything else is changed on the row's page. */
const inCell = ['text', 'integer', 'number', 'boolean', 'date', 'moment', 'time', 'uuid', 'json']
/** Whether a column holds a list of values, which a cell writes as tags. */
export const isList = (c: TableColumn) => c.column?.type.endsWith('[]') ?? false
/** Whether a cell of the column is written in place, whatever the reader may do. */
export const cellOf = (c: TableColumn) =>
  !c.computed &&
  !c.system &&
  !c.link &&
  c.views.row !== 'readonly' &&
  (inCell.includes(c.kind) || isList(c))

/** Why a column is not written in the grid, in words; nothing where it is. */
export function lockedBy(t: Table, c: TableColumn): string | null {
  if (!cellOf(c)) {
    if (c.computed) return 'the database computes it'
    if (c.system) return 'the platform keeps it'
    if (c.link) return 'it is changed on the row’s page'
    if (c.views.row === 'readonly') return 'its owner made it read-only'
    return 'it is changed on the row’s page'
  }
  if (!t.mayUpdate) return 'you may not change this table'
  if (!c.column?.can_update) return 'you may not change this column'
  return null
}

/** The mark of what a column holds, before its name. */
function Mark({ c }: { c: TableColumn }) {
  const Icon = c.relation
    ? Link2
    : isList(c)
      ? List
      : c.kind === 'integer' || c.kind === 'number'
        ? Hash
        : c.kind === 'boolean'
          ? ToggleLeft
          : c.kind === 'date'
            ? Calendar
            : c.kind === 'moment'
              ? CalendarClock
              : c.kind === 'time'
                ? Clock
                : c.kind === 'json'
                  ? Braces
                  : null
  if (!Icon) return null
  return (
    <Box c="dimmed" display="flex" aria-hidden>
      <Icon size={12} />
    </Box>
  )
}

/** What a column's heading holds: the mark of what it is, its name, and a lock where it is not written here. */
export function Heading({ t, c }: { t: Table; c: TableColumn }) {
  const locked = lockedBy(t, c)
  return (
    <Group gap={4} wrap="nowrap">
      <Mark c={c} />
      <Text span>{c.label}</Text>
      {locked && (
        <Box c="dimmed" display="flex" title={`Not changed here: ${locked}`}>
          <Lock size={12} />
        </Box>
      )}
    </Group>
  )
}

/** The rows a column's key points at, by their names: what the filter's values are called. */
function useNames(t: Table, c: TableColumn, ids: string[]) {
  const r = c.relation
  const key = ids.join(',')
  return useRead(['column-names', t.schema, t.table, c.name, key], async (s) => {
    if (!r || !ids.length) return {} as Record<string, string>
    const found = await namesOf(
      s.db,
      s.catalog,
      r.target_schema,
      r.target_table,
      ids,
      r.target_column
    )
    return Object.fromEntries(found.map((one) => [one.id, one.label]))
  })
}

/**
 * The values a column holds among the rows in view, each with how many rows hold it: the
 * checkboxes a spreadsheet filters by. A value is kept while it is checked, so what is
 * unchecked is what the filter holds out — one condition on the column, in the filter the
 * panel builds. Values are the text PostgreSQL groups the column by, which is what the
 * condition compares.
 */
function Values(props: {
  t: Table
  c: TableColumn
  asked: Asked
  filter: Filter
  onFilter: (filter: Filter) => void
}) {
  const { t, c } = props
  // The values are counted under the other conditions and not under this column's own: a
  // value held out stays in the list, unchecked, as a spreadsheet's list keeps it.
  const asked = useMemo(
    () => ({
      ...props.asked,
      filter: {
        groups: props.filter.groups
          .map((group) => ({
            ...group,
            conditions: group.conditions.filter(
              (one) =>
                one.column !== c.name || one.where || (one.op !== 'in' && one.op !== 'not_in')
            ),
          }))
          .filter((group) => group.conditions.length),
      },
    }),
    [props.asked, props.filter, c.name]
  )
  const groups = useRead(['column-values', t.schema, t.table, c.name, asked], (s) =>
    groupsOf(s, t, c.name, asked)
  )
  const known = groups.data?.groups ?? []
  const names = useNames(t, c, c.relation ? known.map((g) => g.key) : [])
  const held = props.filter.groups
    .flatMap((g) => g.conditions)
    .find((one) => one.column === c.name && !one.where && (one.op === 'in' || one.op === 'not_in'))
  const list = held ? [held.value].flat().map(String) : []
  // The values held out: what a `not in` names, or what an `is one of` leaves unnamed.
  const out = new Set(
    held
      ? held.op === 'not_in'
        ? list
        : known.map((g) => g.key).filter((k) => !list.includes(k))
      : []
  )
  const kept = (key: string) => !out.has(key)
  const choose = (key: string, on: boolean) => {
    const next = new Set(out)
    if (on) next.delete(key)
    else next.add(key)
    const rest = props.filter.groups.map((g) => ({
      ...g,
      conditions: g.conditions.filter(
        (one) => one.column !== c.name || one.where || (one.op !== 'in' && one.op !== 'not_in')
      ),
    }))
    const groupsWith = next.size
      ? [
          { any: false, conditions: [{ column: c.name, op: 'not_in' as const, value: [...next] }] },
          ...rest,
        ]
      : rest
    props.onFilter(askedOf({ groups: groupsWith.filter((g) => g.conditions.length) }))
  }
  if (groups.isPending)
    return (
      <Box px="sm" py="xs">
        <Waiting words="Reading the values…" />
      </Box>
    )
  if (groups.isError || !known.length)
    return (
      <Menu.Label>
        {groups.isError ? 'The values could not be read' : 'No values to choose from'}
      </Menu.Label>
    )
  return (
    <>
      <Menu.Label>Show only</Menu.Label>
      <ScrollArea.Autosize mah={260} type="auto">
        {known.map((g) => (
          <Menu.Item key={g.key}>
            <Group gap="xs" justify="space-between" wrap="nowrap">
              <Checkbox
                {...control}
                label={names.data?.[g.key] ?? (g.key === '' ? '(empty)' : g.key)}
                checked={kept(g.key)}
                onChange={(event) => choose(g.key, event.currentTarget.checked)}
              />
              <Text size="xs" c="dimmed">
                {g.count}
              </Text>
            </Group>
          </Menu.Item>
        ))}
      </ScrollArea.Autosize>
      {groups.data?.more && (
        <Menu.Label>
          These are the first {known.length} values: the filter panel reaches the rest.
        </Menu.Label>
      )}
    </>
  )
}

/**
 * What may be done to a column, from its heading: how the rows are sorted by it, and which
 * of its values are shown. What the panel beside the search box asks is the same filter, and
 * is one click away from here.
 */
export function ColumnMenu(props: {
  t: Table
  column: ColumnHead
  asked: Asked
  sort: string[]
  onSort: (sort: string[]) => void
  filter: Filter
  onFilter: (filter: Filter) => void
  onOpenFilter: () => void
}) {
  const { t, column } = props
  const close = useClose()
  const c = t.columns.find((one) => one.name === column.key)
  if (!c) return null
  const sorted = props.sort.find((s) => s.replace(/^-/, '') === c.name)
  const sortBy = (next: string | null) =>
    props.onSort([
      ...props.sort.filter((s) => s.replace(/^-/, '') !== c.name),
      ...(next ? [next] : []),
    ])
  const locked = lockedBy(t, c)
  const item = (label: string, icon: ReactNode, onClick: () => void) => (
    <Menu.Item
      leftSection={icon}
      onClick={() => {
        onClick()
        close()
      }}
    >
      {label}
    </Menu.Item>
  )
  return (
    <>
      {item('Sort ascending', <ArrowUpAZ size={14} />, () => sortBy(c.name))}
      {item('Sort descending', <ArrowDownAZ size={14} />, () => sortBy(`-${c.name}`))}
      {sorted &&
        item('Clear the sort', <X size={14} />, () =>
          props.onSort(props.sort.filter((s) => s.replace(/^-/, '') !== c.name))
        )}
      <Menu.Divider />
      <Values t={t} c={c} asked={props.asked} filter={props.filter} onFilter={props.onFilter} />
      <Menu.Divider />
      {item('Filter this column…', <FilterIcon size={14} />, props.onOpenFilter)}
      {locked && (
        <Menu.Item disabled leftSection={<Lock size={14} />}>
          Not changed here: {locked}
        </Menu.Item>
      )}
    </>
  )
}

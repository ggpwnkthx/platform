import { Accordion, Badge, Group, Stack, Text } from '@mantine/core'
import type { Filter } from '@platform/core'
import Papa from 'papaparse'
import { type ReactNode, useMemo, useState } from 'react'
import { type Column, DataGrid, type SortColumn } from 'react-data-grid'
import type { Arranged } from '../data/Grid.tsx'
import {
  asked,
  type Field,
  grouped,
  operatorsFor,
  type Reading,
  senseOf,
  wordsOf,
} from '../data/records.ts'
import { ColumnsMenu } from '../data/toolbar/ColumnsMenu.tsx'
import { CsvMenu } from '../data/toolbar/CsvMenu.tsx'
import { FilterButton } from '../data/toolbar/FilterButton.tsx'
import { GroupSelect } from '../data/toolbar/GroupSelect.tsx'
import { SearchBox } from '../data/toolbar/SearchBox.tsx'
import { download } from './download.ts'

/** A column of rows already read: its name, its heading, and how a cell of it is drawn. */
export interface RecordColumn<Row> {
  key: string
  title: string
  render?: (row: Row) => ReactNode
  /** What it is sorted and filtered by, where that is not the row's own field. */
  value?: (row: Row) => unknown
}

const ROW = 36

/** Where the reader's arrangement of a list is kept between visits: this browser only. */
const remembered = (key: string | undefined): Arranged[] => {
  if (!key) return []
  try {
    return JSON.parse(localStorage.getItem(`platform.records.${key}`) ?? '[]') as Arranged[]
  } catch {
    return []
  }
}
const remember = (key: string | undefined, arranged: Arranged[]) => {
  if (!key) return
  try {
    localStorage.setItem(`platform.records.${key}`, JSON.stringify(arranged))
  } catch {
    // A browser that keeps nothing keeps the arrangement for the visit only.
  }
}

/**
 * Rows a statement answered with, in the same grid and under the same controls as the rows
 * of a table: search, filter, columns, sort, groups and CSV. They are all in hand, so all of
 * it is done here rather than asked of PostgreSQL again.
 */
export function Records<Row>(props: {
  label: string
  columns: RecordColumn<Row>[]
  rows: readonly Row[]
  rowKey: (row: Row) => string
  /** The first cell of a row that has a page of its own: a link to it. */
  first?: (row: Row, content: ReactNode) => ReactNode
  /** A row clicked anywhere but its links and buttons. */
  onOpen?: (row: Row) => void
  /** The buttons for each row, in a column of their own at its start. */
  actions?: { width: number; render: (row: Row) => ReactNode }
  /** Keeps the reader's columns between visits under this name. */
  remember?: string
  /** What an empty value is shown as. */
  nothing?: string
  empty: string
  /** What may be done besides, at the end of the controls. */
  tools?: ReactNode
  /** Takes the height its parent has left, rather than its rows' up to a screenful. */
  fill?: boolean
}) {
  const { columns, rows } = props
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<Filter>({ groups: [] })
  const [sort, setSort] = useState<string[]>([])
  const [group, setGroup] = useState<string>()
  const [openGroup, setOpenGroup] = useState<string | null>(null)
  const [arranged, setArrangedState] = useState<Arranged[]>(() => remembered(props.remember))
  const setArranged = (next: Arranged[]) => {
    setArrangedState(next)
    remember(props.remember, next)
  }
  // The arrangement kept, of the columns there are now, and the new ones after them.
  const arrangement = useMemo<Arranged[]>(
    () => [
      ...arranged.filter((a) => columns.some((c) => c.key === a.column)),
      ...columns
        .filter((c) => !arranged.some((a) => a.column === c.key))
        .map((c) => ({ column: c.key })),
    ],
    [arranged, columns]
  )
  const readings = useMemo<Reading<Row>[]>(
    () =>
      columns.map((c) => {
        const value = (row: Row) => c.value?.(row) ?? (row as Record<string, unknown>)[c.key]
        return {
          name: c.key,
          value,
          text: (row: Row) => {
            const drawn = c.render?.(row)
            return typeof drawn === 'string' || typeof drawn === 'number'
              ? String(drawn)
              : wordsOf(value(row))
          },
        }
      }),
    [columns]
  )
  const fields = useMemo<Field[]>(
    () =>
      columns.map((c, i) => ({
        name: c.key,
        label: c.title,
        operators: operatorsFor(senseOf(rows.slice(0, 200).map(readings[i]!.value))),
      })),
    [columns, rows, readings]
  )
  // A column groups the rows where some of them share a value: one of a row each is no group.
  const groupable = useMemo(
    () =>
      fields.filter((_, i) => {
        const words = new Set(rows.map(readings[i]!.text))
        return words.size < rows.length && words.size <= 100
      }),
    [fields, rows, readings]
  )
  const shown = useMemo(
    () => asked(rows, readings, { search, filter, sort }),
    [rows, readings, search, filter, sort]
  )
  const byGroup = group && readings.find((r) => r.name === group)
  const exportCsv = () => {
    const visible = arrangement.filter((a) => !a.hidden).map((a) => a.column)
    const read = visible.map((name) => readings.find((r) => r.name === name)!)
    download(
      `${props.label}.csv`,
      Papa.unparse({ fields: visible, data: shown.map((row) => read.map((r) => r.text(row))) }),
      'text/csv'
    )
  }
  const grid = (list: readonly Row[], fill?: boolean) => (
    <RecordGrid
      {...props}
      fill={fill}
      rows={list}
      arrangement={arrangement}
      onArrange={setArranged}
      sort={sort}
      onSort={setSort}
    />
  )
  return (
    <Stack gap="xs" flex={props.fill ? 1 : undefined} mih={props.fill ? 0 : undefined}>
      <Group gap="xs" wrap="wrap">
        <SearchBox value={search} onChange={setSearch} />
        <FilterButton fields={fields} filter={filter} onChange={setFilter} />
        <ColumnsMenu fields={fields} arranged={arrangement} onChange={setArranged} />
        <GroupSelect
          fields={groupable}
          value={group}
          onChange={(next) => {
            setGroup(next)
            setOpenGroup(null)
          }}
        />
        <CsvMenu onExport={exportCsv} />
        {props.tools && <Group ml="auto">{props.tools}</Group>}
      </Group>
      {byGroup ? (
        <Accordion value={openGroup} onChange={setOpenGroup} variant="separated">
          {grouped(shown, byGroup).map((g) => (
            <Accordion.Item key={g.key} value={g.key}>
              <Accordion.Control>
                <Group gap="xs">
                  <Text size="sm">{g.key}</Text>
                  <Badge size="xs" variant="light">
                    {g.rows.length}
                  </Badge>
                </Group>
              </Accordion.Control>
              <Accordion.Panel>{openGroup === g.key && grid(g.rows)}</Accordion.Panel>
            </Accordion.Item>
          ))}
        </Accordion>
      ) : props.fill ? (
        <Stack flex={1} mih={240}>
          {grid(shown, true)}
        </Stack>
      ) : (
        grid(shown)
      )}
      <Text size="xs" c="dimmed">
        {shown.length === rows.length
          ? `${rows.length} ${rows.length === 1 ? 'row' : 'rows'}`
          : `${shown.length} of ${rows.length} rows`}
      </Text>
    </Stack>
  )
}

function RecordGrid<Row>(props: {
  label: string
  columns: RecordColumn<Row>[]
  rows: readonly Row[]
  rowKey: (row: Row) => string
  first?: (row: Row, content: ReactNode) => ReactNode
  onOpen?: (row: Row) => void
  actions?: { width: number; render: (row: Row) => ReactNode }
  nothing?: string
  empty: string
  arrangement: Arranged[]
  onArrange: (next: Arranged[]) => void
  sort: string[]
  onSort: (sort: string[]) => void
  fill?: boolean
}) {
  const { arrangement, first } = props
  const columns = useMemo<Column<Row>[]>(() => {
    const byKey = new Map(props.columns.map((c) => [c.key, c]))
    const visible = arrangement.filter((a) => !a.hidden && byKey.has(a.column))
    const drawn: Column<Row>[] = visible.map((a, i) => {
      const c = byKey.get(a.column)!
      return {
        key: c.key,
        name: c.title,
        width: a.width,
        frozen: a.frozen,
        resizable: true,
        sortable: true,
        draggable: true,
        renderCell: ({ row }) => {
          const value = (row as Record<string, unknown>)[c.key]
          const content =
            c.render?.(row) ??
            (value === null || value === undefined ? (
              <Text span c="dimmed" size="sm">
                {props.nothing ?? '—'}
              </Text>
            ) : (
              wordsOf(value)
            ))
          return i === 0 && first ? first(row, content) : content
        },
      }
    })
    const actions = props.actions
    return actions
      ? [
          {
            key: '__actions',
            name: '',
            width: actions.width,
            frozen: true,
            renderCell: ({ row }) => actions.render(row),
          },
          ...drawn,
        ]
      : drawn
  }, [props.columns, props.actions, props.nothing, arrangement, first])
  const sortColumns: SortColumn[] = props.sort.map((s) => ({
    columnKey: s.replace(/^-/, ''),
    direction: s.startsWith('-') ? 'DESC' : 'ASC',
  }))
  return (
    <DataGrid
      aria-label={props.label}
      columns={columns}
      rows={props.rows}
      getRowKey={props.rowKey}
      rowHeight={ROW}
      // As tall as its rows, up to a screenful; past that it scrolls on its own. A grid that
      // fills takes its parent's height from the style sheet instead.
      style={
        props.fill
          ? undefined
          : { blockSize: Math.min(ROW * (Math.max(props.rows.length, 2) + 1) + 2, 520) }
      }
      renderers={{
        noRowsFallback: (
          <Text size="sm" c="dimmed" p="xs" ta="center" className="records-empty">
            {props.empty}
          </Text>
        ),
      }}
      sortColumns={sortColumns}
      onSortColumnsChange={(next) =>
        props.onSort(next.map((c) => (c.direction === 'DESC' ? `-${c.columnKey}` : c.columnKey)))
      }
      onCellClick={({ row }, event) => {
        // The row's own link and its buttons answer for themselves.
        if (!props.onOpen || (event.target as Element).closest('a, button')) return
        props.onOpen(row)
      }}
      onCellCopy={({ row, column }, event) => {
        event.clipboardData.setData(
          'text/plain',
          wordsOf((row as Record<string, unknown>)[column.key])
        )
        event.preventDefault()
      }}
      onColumnResize={(column, width) =>
        props.onArrange(
          arrangement.map((a) => (a.column === column.key ? { ...a, width: Math.round(width) } : a))
        )
      }
      onColumnsReorder={(from, to) => {
        const next = [...arrangement]
        const a = next.findIndex((x) => x.column === from)
        const b = next.findIndex((x) => x.column === to)
        if (a < 0 || b < 0) return
        next.splice(b, 0, ...next.splice(a, 1))
        props.onArrange(next)
      }}
    />
  )
}

import { ActionIcon, Text } from '@mantine/core'
import { Maximize2 } from 'lucide-react'
import type { TableColumn } from '@platform/core'
import {
  type Column,
  DataGrid,
  type RenderEditCellContentProps,
  renderTextEditor,
  SelectColumn,
  type SortColumn,
} from 'react-data-grid'
import { useMemo } from 'react'
import { ChoiceEditor, yesNo } from '../ui/editors.tsx'
import { drawnBy } from './renderers.ts'
import { staging, useStaged } from './staging.ts'
import type { Row, Table } from './table.ts'

export interface Arranged {
  column: string
  width?: number
  hidden?: boolean
  frozen?: boolean
}

const shown = (value: unknown) =>
  value === null || value === undefined
    ? ''
    : typeof value === 'object'
      ? JSON.stringify(value)
      : String(value)

/** Whether a column may be written in its cell: a word, a number, a date, a choice. */
const inCell = (c: TableColumn) =>
  !!c.column?.can_update &&
  !c.computed &&
  !c.relation &&
  !c.system &&
  c.views.row !== 'readonly' &&
  ['text', 'integer', 'number', 'boolean', 'date', 'moment', 'time', 'uuid'].includes(c.kind) &&
  !c.column.type.endsWith('[]')

/**
 * The rows of a table, in react-data-grid. A cell is edited in place, and the edit is staged:
 * nothing is written until the statements are shown and run. A cell the reader may read and
 * not write is drawn as read-only.
 */
export function Grid(props: {
  t: Table
  rows: Row[]
  arranged: Arranged[]
  names: Record<string, string>
  sort: SortColumn[]
  onSort: (sort: SortColumn[]) => void
  onArrange: (arranged: Arranged[]) => void
  selected: ReadonlySet<string>
  onSelect: (selected: Set<string>) => void
  onOpen: (row: Row) => void
  onEnd: () => void
}) {
  const { t } = props
  const staged = useStaged()
  const columns = useMemo<Column<Row>[]>(() => {
    const byName = new Map(t.columns.map((c) => [c.name, c]))
    const cols: Column<Row>[] = props.arranged
      .filter((a) => !a.hidden && byName.get(a.column))
      .map((a) => {
        const c = byName.get(a.column)!
        const editable = t.mayUpdate && inCell(c)
        return {
          key: c.name,
          name: c.label,
          width: a.width,
          frozen: a.frozen,
          resizable: true,
          sortable: true,
          draggable: true,
          editable,
          cellClass: (row: Row) =>
            staged.get(String(row.id))?.values[c.name] !== undefined ? 'staged' : undefined,
          renderEditCell:
            c.kind === 'boolean' || c.choices
              ? (cell: RenderEditCellContentProps<Row>) => (
                  <ChoiceEditor
                    {...cell}
                    choices={c.choices ? c.choices.map((x) => ({ value: x, label: x })) : yesNo}
                  />
                )
              : renderTextEditor,
          renderCell: ({ row }: { row: Row }) => {
            const value = row[c.name]
            // The column's own renderer draws the cell, when the site has one for it.
            const drawn = drawnBy(c, 'list', value, row, () => {
              if (c.relation && value) return props.names[`${c.name}:${value}`] ?? shown(value)
              if (c.kind === 'boolean')
                return value === null || value === undefined ? '' : value ? 'yes' : 'no'
              if (value === null || value === undefined)
                return (
                  <Text span c="dimmed" size="sm">
                    —
                  </Text>
                )
              return shown(value)
            })
            return drawn
          },
        }
      })
    return [
      SelectColumn,
      {
        key: '__open',
        name: '',
        width: 44,
        frozen: true,
        renderCell: ({ row }: { row: Row }) => (
          <ActionIcon
            variant="subtle"
            size="sm"
            aria-label={`Open row ${row.id}`}
            onClick={() => props.onOpen(row)}
          >
            <Maximize2 size={14} />
          </ActionIcon>
        ),
      },
      ...cols,
    ]
  }, [t, props.arranged, props.names, staged, props.onOpen])
  const rows = useMemo(
    () => props.rows.map((row) => ({ ...row, ...(staged.get(String(row.id))?.values ?? {}) })),
    [props.rows, staged]
  )
  const original = useMemo(
    () => new Map(props.rows.map((row) => [String(row.id), row])),
    [props.rows]
  )
  const stage = (row: Row, column: string, value: unknown) =>
    staging.set(original.get(String(row.id)) ?? row, column, value)
  return (
    <DataGrid
      aria-label={`Rows of ${t.table}`}
      columns={columns}
      rows={rows}
      getRowKey={(row) => String(row.id)}
      selectedRows={props.selected}
      onSelectedRowsChange={(next) => props.onSelect(next as Set<string>)}
      sortColumns={props.sort}
      onSortColumnsChange={props.onSort}
      onRowsChange={(next, { indexes, column }) => {
        for (const at of indexes) stage(next[at]!, column.key, next[at]![column.key])
      }}
      onFill={({ columnKey, sourceRow, targetRow }) => {
        stage(targetRow, columnKey, sourceRow[columnKey])
        return { ...targetRow, [columnKey]: sourceRow[columnKey] }
      }}
      onCellPaste={({ row, column }, event) => {
        const text = event.clipboardData.getData('text/plain')
        const c = t.columns.find((one) => one.name === column.key)
        if (c && t.mayUpdate && inCell(c))
          stage(row, column.key, c.kind === 'boolean' ? /^(t|true|yes|1)$/i.test(text) : text)
        return row
      }}
      onCellCopy={({ row, column }, event) => {
        event.clipboardData.setData('text/plain', shown(row[column.key]))
        event.preventDefault()
      }}
      onColumnResize={(column, width) =>
        props.onArrange(
          props.arranged.map((a) =>
            a.column === column.key ? { ...a, width: Math.round(width) } : a
          )
        )
      }
      onColumnsReorder={(from, to) => {
        const next = [...props.arranged]
        const a = next.findIndex((x) => x.column === from)
        const b = next.findIndex((x) => x.column === to)
        if (a < 0 || b < 0) return
        next.splice(b, 0, ...next.splice(a, 1))
        props.onArrange(next)
      }}
      onScroll={(event) => {
        const el = event.currentTarget
        if (el.scrollTop + el.clientHeight >= el.scrollHeight - 80) props.onEnd()
      }}
      rowHeight={36}
    />
  )
}

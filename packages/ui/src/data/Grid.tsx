import { ActionIcon, Text } from '@mantine/core'
import type { TableColumn } from '@platform/core'
import { Maximize2 } from 'lucide-react'
import { useMemo } from 'react'
import {
  type Column,
  type RenderEditCellContentProps,
  renderTextEditor,
  SelectColumn,
} from 'react-data-grid'
import type { Arranged } from '../ui/arrange.ts'
import { ChoiceEditor, yesNo } from '../ui/editors.tsx'
import { RowGrid, type RowColumn } from '../ui/RowGrid.tsx'
import { wordsOf } from '../ui/words.ts'
import { drawnBy } from './renderers.ts'
import { staging, useStaged } from './staging.ts'
import type { Row, Table } from './table.ts'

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
 * The rows of a table, in the grid. A cell is edited in place, and the edit is staged:
 * nothing is written until the statements are shown and run. A cell the reader may read and
 * not write is drawn as read-only.
 */
export function Grid(props: {
  t: Table
  rows: Row[]
  arranged: Arranged[]
  names: Record<string, string>
  sort: string[]
  onSort: (sort: string[]) => void
  onArrange: (columns: Arranged[]) => void
  selected: ReadonlySet<string>
  onSelect: (selected: Set<string>) => void
  onOpen: (row: Row) => void
  onEnd: () => void
  /** Takes the height its parent has left: the rows of a table are drawn in a region that fills. */
  fill?: boolean
}) {
  const { t } = props
  const staged = useStaged()
  const columns = useMemo<RowColumn<Row>[]>(
    () =>
      t.columns.map((c) => ({
        key: c.name,
        name: c.label,
        editable: t.mayUpdate && inCell(c),
        renderEditCell:
          c.kind === 'boolean' || c.choices
            ? (cell: RenderEditCellContentProps<Row>) => (
                <ChoiceEditor
                  {...cell}
                  choices={c.choices ? c.choices.map((x) => ({ value: x, label: x })) : yesNo}
                />
              )
            : renderTextEditor,
        cellClass: (row: Row) =>
          staged.get(String(row.id))?.values[c.name] !== undefined ? 'staged' : undefined,
        renderCell: (row: Row) => {
          const value = row[c.name]
          // The column's own renderer draws the cell, when the site has one for it.
          return drawnBy(c, 'list', value, row, () => {
            if (c.relation && value) return props.names[`${c.name}:${value}`] ?? wordsOf(value)
            if (c.kind === 'boolean')
              return value === null || value === undefined ? '' : value ? 'yes' : 'no'
            if (value === null || value === undefined)
              return (
                <Text span c="dimmed" size="sm">
                  —
                </Text>
              )
            return wordsOf(value)
          })
        },
      })),
    [t, props.names, staged]
  )
  const leading = useMemo<Column<Row>[]>(
    () => [
      SelectColumn,
      {
        key: '__open',
        name: '',
        width: 44,
        frozen: true,
        renderCell: ({ row }) => (
          <ActionIcon size="sm" aria-label={`Open row ${row.id}`} onClick={() => props.onOpen(row)}>
            <Maximize2 size={14} />
          </ActionIcon>
        ),
      },
    ],
    [props.onOpen]
  )
  const rows = useMemo(
    () =>
      // Only a row with a staged value is drawn as another: the rest are the rows as read.
      staged.size === 0
        ? props.rows
        : props.rows.map((row) => {
            const values = staged.get(String(row.id))?.values
            return values ? { ...row, ...values } : row
          }),
    [props.rows, staged]
  )
  const original = useMemo(
    () => new Map(props.rows.map((row) => [String(row.id), row])),
    [props.rows]
  )
  const stage = (row: Row, column: string, value: unknown) =>
    staging.set(original.get(String(row.id)) ?? row, column, value)
  return (
    <RowGrid
      label={`Rows of ${t.table}`}
      columns={columns}
      leading={leading}
      rows={rows}
      getRowKey={(row) => String(row.id)}
      empty="No rows here"
      arrangement={props.arranged}
      onArrange={props.onArrange}
      sort={props.sort}
      onSort={props.onSort}
      selected={props.selected}
      onSelect={props.onSelect}
      onEnd={props.onEnd}
      fill={props.fill}
      edit={{
        onRowsChange: (next, { indexes, column }) => {
          for (const at of indexes) stage(next[at]!, column.key, next[at]![column.key])
        },
        onFill: ({ columnKey, sourceRow, targetRow }) => {
          stage(targetRow, columnKey, sourceRow[columnKey])
          return { ...targetRow, [columnKey]: sourceRow[columnKey] }
        },
        onCellPaste: ({ row, column }, event) => {
          const text = event.clipboardData.getData('text/plain')
          const c = t.columns.find((one) => one.name === column.key)
          if (c && t.mayUpdate && inCell(c))
            stage(row, column.key, c.kind === 'boolean' ? /^(t|true|yes|1)$/i.test(text) : text)
          return row
        },
      }}
    />
  )
}

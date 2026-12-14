import { Group, Text } from '@mantine/core'
import {
  deleteStatement,
  describe,
  insertReturningStatement,
  namesOf,
  rowsById,
  type TableColumn,
  updateStatement,
} from '@platform/core'
import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import {
  type Column,
  type RenderEditCellContentProps,
  renderTextEditor,
  SelectColumn,
} from 'react-data-grid'
import type { ReactNode } from 'react'
import type { Statement, Statements } from '../change/change.ts'
import { useSession } from '../session/session.ts'
import { momentOf, useSaving } from '../session/settings.ts'
import type { Arranged } from '../ui/arrange.ts'
import { ToolButton } from '../ui/controls.tsx'
import { ChoiceEditor, yesNo } from '../ui/editors.tsx'
import { type Cell, type ColumnHead, RowGrid, type RowColumn } from '../ui/RowGrid.tsx'
import { grouped, wordsOf } from '../ui/words.ts'
import { block } from './block.ts'
import { JsonEditor, RelationEditor, TagsEditor } from './CellEditors.tsx'
import { drawnBy } from './renderers.ts'
import { staging, useStaged, word } from './staging.ts'
import type { Row, Table } from './table.ts'
import { cellOf, Heading, isList } from './toolbar/ColumnMenu.tsx'
import { typed, written } from './written.ts'
import { writing, type Result } from './writing.tsx'

/** A cell changed, as the reader made the change: the row as it was read, and what was and is in the cell. */
interface Change {
  /** The key the row's changes are held under: its id, or the key of a row to be made. */
  key: string
  /** The row as it was read; nothing for a row that is to be made. */
  row: Row | null
  column: string
  was: unknown
  now: unknown
}

/** One cell to change, before the row it is of is known to be changed already. */
interface Edit {
  row: Row
  column: string
  value: unknown
}

/** Whether a row is one to be made: it has no id, but a key of its own, or none yet. */
const isNew = (row: Row): row is Row & { __new: string } => typeof row.__new === 'string'
/** The key a row's changes are held under: its id, or the key of a row to be made. */
const keyOf = (row: Row) => (isNew(row) ? row.__new : String(row.id))

/** Whether a cell of the column is written in place: by what the reader may do to that row. */
const editable = (t: Table, c: TableColumn) => (row: Row) =>
  isNew(row)
    ? t.mayInsert && !!c.column?.can_insert && cellOf(c)
    : t.mayUpdate && !!c.column?.can_update && cellOf(c)

/** The editor a cell of the column is written with. */
const editor = (c: TableColumn) => {
  if (c.relation)
    return (cell: RenderEditCellContentProps<Row>) => (
      <RelationEditor
        {...cell}
        target={{
          schema: c.relation!.target_schema,
          table: c.relation!.target_table,
          column: c.relation!.target_column,
        }}
      />
    )
  if (c.kind === 'json') return (cell: RenderEditCellContentProps<Row>) => <JsonEditor {...cell} />
  if (isList(c)) return (cell: RenderEditCellContentProps<Row>) => <TagsEditor {...cell} />
  if (c.kind === 'boolean' || c.choices)
    return (cell: RenderEditCellContentProps<Row>) => (
      <ChoiceEditor
        {...cell}
        choices={c.choices ? c.choices.map((x) => ({ value: x, label: x })) : yesNo}
      />
    )
  return renderTextEditor
}

/**
 * The rows of a table, in the grid. A cell is edited in place, and the edit is staged:
 * nothing is written until the statements are shown and run — or, where the reader chose
 * to save as they go, it is written as it is made and may be taken back. A cell the reader
 * may read and not write is drawn as read-only, and says why from its heading.
 *
 * The grid works as a spreadsheet does. There is always an empty row at the end to write a
 * new one in; a block pasted over a cell is spread over the rows and columns it covers; a
 * range of cells is chosen with shift, copied as one block, emptied with Delete, and summed
 * in the bar under the grid.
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
  /** What may be done to a column, from its heading. */
  menu?: (column: ColumnHead) => ReactNode
  /** What a grid with no rows says. */
  empty?: ReactNode
  /** Takes the height its parent has left: the rows of a table are drawn in a region that fills. */
  fill?: boolean
}) {
  const { t } = props
  const signed = useSession()
  const immediate = useSaving()
  const staged = useStaged(t.schema, t.table)
  const originals = useMemo(
    () => new Map(props.rows.map((row) => [String(row.id), row])),
    [props.rows]
  )
  const columnOf = (name: string) => t.columns.find((one) => one.name === name)

  // The rows as they are drawn: as read, with what is staged of them; then the rows to be
  // made; then the empty row the next one is written in, as a spreadsheet has one.
  const rows = useMemo<Row[]>(() => {
    const held = props.rows.map((row) => {
      const values = staged.get(String(row.id))?.values
      return values ? { ...row, ...values } : row
    })
    if (!t.mayInsert) return held
    const made = [...staged]
      .filter(([, one]) => !one.row)
      .map(([key, one]) => ({ __new: key, ...one.values }))
    return [...held, ...made, { __new: '' }]
  }, [props.rows, staged, t.mayInsert])

  // The names of the rows a staged key points at, which the pages read did not name.
  const missing = useMemo(() => {
    const out: Record<string, string[]> = {}
    for (const c of t.columns) {
      if (!c.relation) continue
      const ids = new Set<string>()
      for (const row of rows) {
        const value = row[c.name]
        if (value !== null && value !== undefined && !props.names[`${c.name}:${value}`])
          ids.add(String(value))
      }
      if (ids.size) out[c.name] = [...ids]
    }
    return out
  }, [rows, t, props.names])
  const found = useQuery({
    queryKey: ['staged-names', t.schema, t.table, missing],
    queryFn: async () => {
      const out: Record<string, string> = {}
      for (const [name, ids] of Object.entries(missing)) {
        const r = columnOf(name)?.relation
        if (!r) continue
        for (const one of await namesOf(
          signed.db,
          signed.catalog,
          r.target_schema,
          r.target_table,
          ids,
          r.target_column
        ))
          out[`${name}:${one.id}`] = one.label
      }
      return out
    },
    enabled: Object.keys(missing).length > 0,
  })
  const names = useMemo(
    () => ({ ...props.names, ...(found.data ?? {}) }),
    [props.names, found.data]
  )

  /** The changes a set of cells makes: an empty row written in is one row, however many cells. */
  const collect = (edits: readonly Edit[]): Change[] => {
    const turned = new Map<Row, string>()
    return edits.map(({ row, column, value }) => {
      const made = isNew(row)
      const original = made ? null : (originals.get(String(row.id)) ?? row)
      let key = keyOf(row)
      if (made && !key) {
        const known = turned.get(row)
        key = known ?? staging.add(t.schema, t.table)
        turned.set(row, key)
      }
      return { key, row: original, column, was: original?.[column] ?? null, now: value }
    })
  }
  const label = (column: string) => columnOf(column)?.label ?? column
  const named = (row: Row | null) =>
    row ? (t.label ? wordsOf(row[t.label]) : '') || String(row.id) : 'New row'
  const lines = (changes: readonly Change[]) =>
    changes.map((c) => `${named(c.row)} — ${label(c.column)}: ${word(c.was)} → ${word(c.now)}`)

  /**
   * What takes a change back: the rows as they are now, for their versions guard the
   * statements; a row that was made is taken away, a row that was changed is given back
   * what it held.
   */
  const undoOf =
    (byRow: { key: string; row: Row | null; cells: Change[] }[]) =>
    async (results: readonly Result[]): Promise<Statements | null> => {
      const ids = [
        ...byRow.filter((one) => one.row).map((one) => one.key),
        ...results
          .flatMap((r) => r.rows.map((row) => row.id))
          .filter((id) => id !== undefined)
          .map(String),
      ]
      if (!ids.length) return null
      const now = new Map(
        (
          await rowsById(
            signed.db,
            t.schema,
            t.table,
            t.keepsVersions ? ['id', 'version'] : ['id'],
            ids
          )
        ).map((row) => [String(row.id), row.version as number | undefined])
      )
      const out: Statement[] = []
      byRow.forEach((one, at) => {
        if (one.row) {
          if (!now.has(one.key)) return
          const was = Object.fromEntries(
            one.cells.map((c) => [c.column, written(columnOf(c.column), c.was)])
          )
          out.push({
            ...updateStatement(t.schema, t.table, one.key, was, now.get(one.key)),
            changesARow: true,
          })
        } else {
          const id = results[at]?.rows[0]?.id
          if (id === undefined || !now.has(String(id))) return
          out.push({
            ...deleteStatement(t.schema, t.table, String(id), now.get(String(id))),
            changesARow: true,
          })
        }
      })
      return out.length ? out : null
    }

  /** Writes the changes as they are made, where the reader chose to save that way. */
  const save = async (changes: Change[]) => {
    const keys = [...new Set(changes.map((c) => c.key))]
    // Each row is written as it is drawn: all that is staged of it, not only the cells just
    // changed, so that a row whose first write was refused is written whole when it is mended.
    const byRow = keys.map((key) => {
      const held = staging.of(t.schema, t.table).get(key)
      const values = Object.fromEntries(
        Object.entries(held?.values ?? {}).map(([column, value]) => [
          column,
          written(columnOf(column), value),
        ])
      )
      return { key, row: held?.row ?? null, cells: changes.filter((c) => c.key === key), values }
    })
    const statements = byRow.map(({ key, row, values }) =>
      row
        ? {
            ...updateStatement(t.schema, t.table, key, values, row.version as number),
            changesARow: true,
          }
        : insertReturningStatement(t.schema, t.table, values)
    )
    const { error, at } = await writing.now({
      title:
        changes.length === 1
          ? `Change ${label(changes[0]!.column)}`
          : `Change ${changes.length} cells`,
      statements,
      said: lines(changes),
      undo: undoOf(byRow),
      // A row that was made is written: it is not one to be made any longer, and the rows
      // read again hold it. A row that was changed is left as it is drawn until they do.
      written: () => {
        for (const one of byRow) if (!one.row) staging.forget(t.schema, t.table, one.key)
      },
      done: () => {
        for (const key of keys) staging.forget(t.schema, t.table, key)
      },
    })
    // Nothing was written, and the changes wait as they are. The statement that was refused
    // says which row: that row is marked, here and in the bar under the grid.
    const failed = at === undefined ? undefined : byRow[at]
    if (error && failed) staging.refuse(t.schema, t.table, failed.key, describe(error).title)
  }

  /**
   * Changes the cells. They are staged either way, so that they are drawn at once and are
   * not lost; where the reader chose to save as they go they are then written, and what
   * was written is forgotten. A cell written with what it already holds is no change.
   */
  const apply = (changes: Change[]) => {
    const made = changes.filter((c) =>
      staging.set(t.schema, t.table, c.key, c.row, c.column, c.now)
    )
    if (immediate && made.length) void save(made)
  }

  const columns = useMemo<RowColumn<Row>[]>(
    () =>
      t.columns.map((c) => ({
        key: c.name,
        name: c.label,
        editable: editable(t, c),
        renderEditCell: editor(c),
        // An editor that draws its list or its document outside the cell writes when its own
        // input loses focus, and not when the click lands in that layer.
        commitOnOutsideClick: !c.relation && c.kind !== 'json' && !isList(c),
        heading: <Heading t={t} c={c} />,
        cellClass: (row: Row) => {
          const changed = staged.get(keyOf(row))
          const classes = [
            changed && c.name in changed.values ? 'staged' : '',
            changed?.refused ? 'refused' : '',
            c.kind === 'integer' || c.kind === 'number' ? 'right' : '',
          ]
          return classes.join(' ') || undefined
        },
        renderCell: (row: Row) => {
          const value = row[c.name]
          // The column's own renderer draws the cell, when the site has one for it.
          return drawnBy(c, 'list', value, row, () => {
            if (c.relation && value) return names[`${c.name}:${value}`] ?? wordsOf(value)
            if (c.kind === 'boolean')
              return value === null || value === undefined ? '' : value ? 'yes' : 'no'
            if (value === null || value === undefined)
              // A row that is to be made is empty where nothing is written yet.
              return isNew(row) ? null : (
                <Text span c="dimmed" size="sm">
                  —
                </Text>
              )
            // A number and a moment are drawn as they are read; what they are is in the
            // cell's own words, which is what a copy, a search and a CSV hold.
            if (c.kind === 'moment' || c.kind === 'integer' || c.kind === 'number')
              return (
                <Text span title={wordsOf(value)}>
                  {c.kind === 'moment' ? momentOf(value) : grouped(value)}
                </Text>
              )
            return wordsOf(value)
          })
        },
      })),
    [t, names, staged]
  )
  const leading = useMemo<Column<Row>[]>(
    () => [
      SelectColumn,
      {
        key: '__open',
        name: '',
        width: 64,
        frozen: true,
        renderCell: ({ row }) =>
          // A row that is to be made has no page of its own yet.
          !('id' in row) ? null : (
            <ToolButton
              variant="subtle"
              aria-label={`Open row ${row.id}`}
              onClick={() => props.onOpen(row)}
            >
              Open
            </ToolButton>
          ),
      },
    ],
    [props.onOpen]
  )

  /** What the bar under the grid says of the cells chosen: what they are, and what the numbers among them come to. */
  const summarize = (cells: readonly Cell<Row>[]) => {
    const numbers = cells.flatMap(({ row, key }) => {
      const c = columnOf(key)
      if (!c || (c.kind !== 'integer' && c.kind !== 'number')) return []
      const text = wordsOf(row[key])
      const n = Number(text)
      return text.trim() === '' || Number.isNaN(n) ? [] : [n]
    })
    const filled = cells.filter(({ row, key }) => wordsOf(row[key]) !== '').length
    const sum = numbers.reduce((all, one) => all + one, 0)
    const plain = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 })
    return (
      <Group gap="md">
        <Text span>{cells.length} cells chosen</Text>
        {filled < cells.length && <Text span>{filled} with a value</Text>}
        {numbers.length > 0 && (
          <>
            <Text span>Sum {plain(sum)}</Text>
            <Text span>Average {plain(sum / numbers.length)}</Text>
            <Text span>Lowest {plain(Math.min(...numbers))}</Text>
            <Text span>Highest {plain(Math.max(...numbers))}</Text>
          </>
        )}
      </Group>
    )
  }

  return (
    <RowGrid
      label={`Rows of ${t.table}`}
      columns={columns}
      leading={leading}
      rows={rows}
      getRowKey={(row) => (isNew(row) ? `new:${row.__new}` : String(row.id))}
      unselectable={isNew}
      rowClass={(row) => (isNew(row) ? (row.__new ? 'made' : 'blank') : undefined)}
      empty={props.empty ?? 'No rows here'}
      numbered
      arrangement={props.arranged}
      onArrange={props.onArrange}
      sort={props.sort}
      onSort={props.onSort}
      selected={props.selected}
      onSelect={props.onSelect}
      onOpen={props.onOpen}
      onEnd={props.onEnd}
      fill={props.fill}
      menu={props.menu}
      summarize={summarize}
      onUndo={() => {
        // What was written at once is taken back first; then what is staged and not written.
        if (immediate)
          void writing.undo().then((taken) => !taken && staging.undo(t.schema, t.table))
        else staging.undo(t.schema, t.table)
      }}
      onRedo={() => {
        if (!immediate) staging.redo(t.schema, t.table)
      }}
      onClear={(cells) =>
        apply(
          collect(
            cells.flatMap(({ row, key }) => {
              const c = columnOf(key)
              return c && editable(t, c)(row) ? [{ row, column: key, value: null }] : []
            })
          )
        )
      }
      onPaste={(at, text) => {
        const shown = props.arranged.filter((a) => !a.hidden).map((a) => a.column)
        const start = shown.indexOf(at.key)
        if (start < 0) return
        const edits = block(text).flatMap((line, down) => {
          // Past the last row, the block makes rows: where the table takes them.
          const row = rows[at.rowIdx + down] ?? (t.mayInsert ? { __new: '' } : undefined)
          if (!row) return []
          return line.flatMap((text, across) => {
            const name = shown[start + across]
            const c = name === undefined ? undefined : columnOf(name)
            return c && editable(t, c)(row) ? [{ row, column: name!, value: typed(c, text) }] : []
          })
        })
        apply(collect(edits))
      }}
      edit={{
        onRowsChange: (next, { indexes, column }) => {
          apply(
            collect(
              indexes.map((at) => ({
                row: rows[at]!,
                column: column.key,
                value: next[at]![column.key],
              }))
            )
          )
        },
        onFill: ({ columnKey, sourceRow, targetRow }) => {
          apply(collect([{ row: targetRow, column: columnKey, value: sourceRow[columnKey] }]))
          return { ...targetRow, [columnKey]: sourceRow[columnKey] }
        },
      }}
    />
  )
}

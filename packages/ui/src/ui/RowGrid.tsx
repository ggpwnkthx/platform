import { ActionIcon, Group, Menu, Text } from '@mantine/core'
import { ChevronDown } from 'lucide-react'
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  type CalculatedColumn,
  type CellMouseArgs,
  type Column,
  DataGrid,
  type RenderEditCellContentProps,
  renderSortIcon,
  renderSortPriority,
  type SortColumn,
} from 'react-data-grid'
import { type Arranged, reordered, resized } from './arrange.ts'
import { wordsOf } from './words.ts'

/** A column of rows: its name, what a cell of it is drawn as, and whether it may be written. */
export interface RowColumn<Row> {
  key: string
  name: string
  renderCell: (row: Row) => ReactNode
  /** Whether a cell of it is written in place, and with what. A function says so for each row. */
  editable?: boolean | ((row: Row) => boolean)
  renderEditCell?: (props: RenderEditCellContentProps<Row>) => ReactNode
  /** A class of the cell, for a rule in `theme.css` to draw it: a staged value, say. */
  cellClass?: (row: Row) => string | undefined
  /** What the heading holds in place of the name: a mark of what the column is, and its name. */
  heading?: ReactNode
  /** Whether a click outside an open editor leaves it without writing what was typed. */
  commitOnOutsideClick?: boolean
}

/** A cell of the grid: the row it is of, where the row stands, and the column it is in. */
export interface Cell<Row> {
  row: Row
  rowIdx: number
  key: string
}

/** Where a cell is: which row, and which column. */
interface At {
  rowIdx: number
  key: string
}

/** The rows and the columns a range spans: the first and the last of each. */
interface Bounds {
  rows: [number, number]
  keys: [number, number]
}

/** Whether a cell is one of those a range spans. */
function inRange(bounds: Bounds | null, order: readonly string[], rowIdx: number, key: string) {
  if (!bounds) return false
  const at = order.indexOf(key)
  return (
    rowIdx >= bounds.rows[0] &&
    rowIdx <= bounds.rows[1] &&
    at >= bounds.keys[0] &&
    at <= bounds.keys[1]
  )
}

/** What a column's menu is told of its column: the key it is known by, and what it is called. */
export interface ColumnHead {
  key: string
  name: string
}

/** What a column's menu holds, as the list's own controls make it. */
const MenuContext = createContext<((column: ColumnHead) => ReactNode) | undefined>(undefined)
/** What an item of a column's menu is given, to close the menu when it is chosen. */
const CloseContext = createContext<() => void>(() => undefined)
/** For an item of a column's menu: closes the menu it is in. */
export const useClose = () => useContext(CloseContext)

/**
 * The menu of a column, from its heading. What it holds is made when it opens, so that it
 * says what is true then — and again whenever the list is drawn again while it is open.
 */
function ColumnMenu({ column, tabIndex }: { column: ColumnHead; tabIndex: number }) {
  const menu = useContext(MenuContext)
  const [opened, setOpened] = useState(false)
  const close = useCallback(() => setOpened(false), [])
  if (!menu) return null
  return (
    <CloseContext.Provider value={close}>
      <Menu
        opened={opened}
        onChange={setOpened}
        closeOnItemClick={false}
        position="bottom-start"
        withinPortal
      >
        <Menu.Target>
          <ActionIcon
            size="xs"
            tabIndex={tabIndex}
            aria-label={`${column.name} options`}
            // The menu is a button of its own: opening it does not sort the column.
            onClick={(event) => event.stopPropagation()}
          >
            <ChevronDown size={12} />
          </ActionIcon>
        </Menu.Target>
        <Menu.Dropdown>{opened && menu(column)}</Menu.Dropdown>
      </Menu>
    </CloseContext.Provider>
  )
}

/** How tall a row is, and how near the end of what is drawn the reader is. */
const ROW = 36
const NEAR = 80

/** Whether the grid would let a cell of that column be written. */
const writable = <Row,>(column: CalculatedColumn<Row>, row: Row) =>
  column.renderEditCell != null &&
  (typeof column.editable === 'function' ? column.editable(row) : column.editable) !== false

/**
 * The grid of rows, whichever rows they are: a table's, read as the reader comes to its
 * end, or rows already read — a statement's answer, the objects of a schema. What is the
 * same for all of them is held here: which columns the arrangement shows and how wide, how
 * they are sorted, resized, reordered and copied, what an empty grid says, and when the
 * reader has come to the end of it. What differs — how a cell is drawn, whether it may be
 * written, what stands at the start of a row — is the caller's.
 *
 * The grid answers the pointer and the keys as a spreadsheet does. A click opens the cell's
 * editor where the reader may write it, and the grid is told which cells those are; a
 * shift-click or shift-arrow chooses a range of cells, which is copied as one block and is
 * what the bar under the grid sums. A range is only ever chosen: what is done to it is the
 * caller's.
 */
export function RowGrid<Row>(props: {
  label: string
  columns: RowColumn<Row>[]
  /** The arrangement: which of the columns are shown, how wide, and which stay put. */
  arrangement: Arranged[]
  onArrange: (next: Arranged[]) => void
  /** What the rows are sorted by: a column's name, or its name after `-` for the other way. */
  sort: string[]
  onSort: (next: string[]) => void
  rows: readonly Row[]
  getRowKey: (row: Row) => string
  /** What a grid with no rows says. */
  empty: ReactNode
  /** Columns of their own at the start of every row: the choice of rows, a row's buttons. */
  leading?: Column<Row>[]
  /** Numbers the rows, in a column of their own at the start. */
  numbered?: boolean
  selected?: ReadonlySet<string>
  onSelect?: (next: Set<string>) => void
  /** The rows that may not be chosen with the checkbox at their start. */
  unselectable?: (row: Row) => boolean
  /** A class of the row, for a rule in `theme.css` to draw it. */
  rowClass?: (row: Row) => string | undefined
  /** A row opened from a cell that may not be written in place: by a double-click, or by Enter. */
  onOpen?: (row: Row) => void
  /**
   * Whether a click on a cell that may not be written opens its row at once. A list with
   * nothing to write in its cells — the objects of a schema, a statement's answer — opens a
   * row with a click; a list of a table's rows leaves a click to choose and to write.
   */
  openOnClick?: boolean
  /** Takes the height its parent has left, rather than its rows' up to a screenful. */
  fill?: boolean
  /** What a grid whose cells may be written in place is told: the writes, the fill. */
  edit?: Pick<React.ComponentProps<typeof DataGrid<Row>>, 'onRowsChange' | 'onFill'>
  /** What is pasted over a cell: the cell it starts at, and the words. A block is the caller's to spread. */
  onPaste?: (at: Cell<Row>, text: string) => void
  /** What Delete does to the cells chosen: they are emptied. */
  onClear?: (cells: readonly Cell<Row>[]) => void
  /** What Ctrl+Z and Ctrl+Y do among the cells. */
  onUndo?: () => void
  onRedo?: () => void
  /** What the menu of a column holds: what may be done to that column. */
  menu?: (column: ColumnHead) => ReactNode
  /** What the bar under the grid says of the cells chosen. */
  summarize?: (cells: readonly Cell<Row>[]) => ReactNode
  /** When the reader has come to the end of what is drawn: more of the rows are read. */
  onEnd?: () => void
}) {
  const { arrangement, leading } = props
  const columns = useMemo<Column<Row>[]>(() => {
    const byKey = new Map(props.columns.map((c) => [c.key, c]))
    const drawn = arrangement.flatMap((a) => {
      const c = byKey.get(a.column)
      if (!c || a.hidden) return []
      return [
        {
          key: c.key,
          name: c.name,
          width: a.width,
          frozen: a.frozen,
          resizable: true,
          sortable: true,
          draggable: true,
          editable: c.editable,
          renderEditCell: c.renderEditCell,
          editorOptions: { commitOnOutsideClick: c.commitOnOutsideClick ?? true },
          cellClass: c.cellClass,
          renderCell: ({
            row,
            rowIdx,
            column,
          }: {
            row: Row
            rowIdx: number
            column: { key: string }
          }) => (
            <>
              {inRange(held.current, orderRef.current, rowIdx, column.key) && (
                <div className="cell-range" aria-hidden />
              )}
              {c.renderCell(row)}
            </>
          ),
          renderHeaderCell: ({ sortDirection, priority, tabIndex }) => (
            <Group gap={4} wrap="nowrap" justify="space-between" w="100%" miw={0}>
              <Group gap={4} wrap="nowrap" miw={0}>
                {c.heading ?? c.name}
                {renderSortIcon({ sortDirection })}
                {renderSortPriority({ priority })}
              </Group>
              <ColumnMenu column={{ key: c.key, name: c.name }} tabIndex={tabIndex} />
            </Group>
          ),
        } satisfies Column<Row>,
      ]
    })
    // The column that numbers the rows, as a spreadsheet numbers them.
    const numbers: Column<Row> = {
      key: '__number',
      name: '#',
      width: 46,
      frozen: true,
      renderCell: ({ rowIdx }) => (
        <Text size="xs" c="dimmed">
          {rowIdx + 1}
        </Text>
      ),
    }
    return [...(props.numbered ? [numbers] : []), ...(leading ?? []), ...drawn]
  }, [props.columns, arrangement, leading, props.numbered])
  // The columns in view, in the order they are drawn: what a range and a paste are measured in.
  const order = useMemo<string[]>(
    () => columns.map((c) => c.key).filter((key) => props.columns.some((c) => c.key === key)),
    [columns, props.columns]
  )
  const all = columns.map((c) => c.key)
  // What is chosen, read by the cells as they are drawn: the cells were made when the
  // columns were, and are not made again for every cell of a new range.
  const orderRef = useRef<string[]>([])
  orderRef.current = order
  // The cell the reader is on, as the grid moves it.
  const active = useRef<At | null>(null)
  const [range, setRange] = useState<{ from: At; to: At } | null>(null)
  const bounds = useMemo<Bounds | null>(() => {
    if (!range) return null
    const from = order.indexOf(range.from.key)
    const to = order.indexOf(range.to.key)
    if (from < 0 || to < 0) return null
    return {
      rows: [
        Math.max(0, Math.min(range.from.rowIdx, range.to.rowIdx)),
        Math.min(props.rows.length - 1, Math.max(range.from.rowIdx, range.to.rowIdx)),
      ],
      keys: [Math.min(from, to), Math.max(from, to)],
    }
  }, [range, order, props.rows.length])
  const held = useRef<Bounds | null>(null)
  held.current = bounds
  const cells = useMemo<Cell<Row>[]>(() => {
    if (!bounds) return []
    const out: Cell<Row>[] = []
    for (let rowIdx = bounds.rows[0]; rowIdx <= bounds.rows[1]; rowIdx++) {
      const row = props.rows[rowIdx]
      if (!row) continue
      for (let at = bounds.keys[0]; at <= bounds.keys[1]; at++)
        out.push({ row, rowIdx, key: order[at]! })
    }
    return out
  }, [bounds, order, props.rows])
  /** The cells a key acts on: those chosen, or the one the reader is on. */
  const acted = (row: Row, rowIdx: number, key: string): Cell<Row>[] =>
    cells.length ? cells : [{ row, rowIdx, key }]
  const move = (to: At, from: At) => {
    setRange({ from, to })
    return { idx: all.indexOf(to.key), rowIdx: to.rowIdx }
  }
  /** Where an arrow key leads from a cell, held within the rows and the columns in view. */
  const beside = (at: At, row: number, column: number): At => ({
    rowIdx: Math.min(props.rows.length - 1, Math.max(0, at.rowIdx + row)),
    key: order[Math.min(order.length - 1, Math.max(0, order.indexOf(at.key) + column))] ?? at.key,
  })
  const sortColumns: SortColumn[] = props.sort.map((s) => ({
    columnKey: s.replace(/^-/, ''),
    direction: s.startsWith('-') ? 'DESC' : 'ASC',
  }))
  const bar =
    props.summarize && cells.length > 1 ? (
      <div className="grid-status" role="status">
        {props.summarize(cells)}
      </div>
    ) : null
  return (
    <div className={props.fill ? 'rows fill' : 'rows'}>
      <MenuContext.Provider value={props.menu}>
        <DataGrid
          aria-label={props.label}
          columns={columns}
          rows={props.rows}
          getRowKey={props.getRowKey}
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
          selectedRows={props.selected}
          isRowSelectionDisabled={props.unselectable}
          rowClass={props.rowClass}
          onSelectedRowsChange={(next) => props.onSelect?.(next as Set<string>)}
          sortColumns={sortColumns}
          onSortColumnsChange={(next) =>
            props.onSort(
              next.map((c) => (c.direction === 'DESC' ? `-${c.columnKey}` : c.columnKey))
            )
          }
          onActivePositionChange={({ rowIdx, column }) => {
            active.current = rowIdx >= 0 && column ? { rowIdx, key: column.key } : null
          }}
          onCellMouseDown={({ rowIdx, column }: CellMouseArgs<Row>, event) => {
            if (!event.shiftKey) return
            // Shift extends what is chosen from where the reader was, as a spreadsheet does.
            const from = range?.from ?? active.current ?? { rowIdx, key: column.key }
            setRange({ from, to: { rowIdx, key: column.key } })
          }}
          onCellClick={(args: CellMouseArgs<Row>, event) => {
            if (event.shiftKey) return
            setRange(null)
            const { row, column } = args
            // The row's own link and its buttons answer for themselves.
            if ((event.target as Element).closest('a, button')) return
            // A click writes in the cell where the reader may write: the grid itself knows
            // which cells those are. A cell that is not one is chosen, and where the list
            // has nothing to write in, it opens its row.
            if (writable(column, row)) args.setActivePosition({ enableEditor: true })
            else if (props.openOnClick && props.onOpen && order.includes(column.key))
              props.onOpen(row)
            else args.setActivePosition()
          }}
          onCellDoubleClick={({ row, column }: CellMouseArgs<Row>) => {
            // A cell that may not be written has nothing to open: the row's own page opens.
            if (props.onOpen && !writable(column, row) && order.includes(column.key))
              props.onOpen(row)
          }}
          onCellKeyDown={(args, event) => {
            if (args.mode !== 'ACTIVE' || !args.column) return
            const { key, shiftKey } = event
            const command = event.ctrlKey || event.metaKey
            const letter = key.toLowerCase()
            const here = { rowIdx: args.rowIdx, key: args.column.key }
            if (command && letter === 'z') {
              event.preventGridDefault()
              if (shiftKey) props.onRedo?.()
              else props.onUndo?.()
            } else if (command && letter === 'y') {
              event.preventGridDefault()
              props.onRedo?.()
            } else if (command && letter === 'a') {
              event.preventGridDefault()
              const last = props.rows.length - 1
              if (order.length && last >= 0)
                setRange({
                  from: { rowIdx: 0, key: order[0]! },
                  to: { rowIdx: last, key: order.at(-1)! },
                })
            } else if (shiftKey && key.startsWith('Arrow')) {
              event.preventGridDefault()
              const from = range?.from ?? here
              const to = beside(
                range?.to ?? here,
                key === 'ArrowDown' ? 1 : key === 'ArrowUp' ? -1 : 0,
                key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0
              )
              args.setActivePosition(move(to, from))
            } else if (key === 'Delete' || key === 'Backspace') {
              event.preventGridDefault()
              props.onClear?.(acted(args.row, args.rowIdx, args.column.key))
            } else if (key === 'Enter' && props.onOpen && !writable(args.column, args.row)) {
              event.preventGridDefault()
              if (order.includes(args.column.key)) props.onOpen(args.row)
            }
          }}
          onCellCopy={({ row, column }, event) => {
            // What is copied is what is chosen: a block, in the rows and columns it spans.
            const list = acted(row, active.current?.rowIdx ?? 0, column.key)
            const lines = new Map<number, string[]>()
            for (const cell of list)
              lines.set(cell.rowIdx, [
                ...(lines.get(cell.rowIdx) ?? []),
                wordsOf((cell.row as Record<string, unknown>)[cell.key]),
              ])
            event.clipboardData.setData(
              'text/plain',
              [...lines.entries()].map(([, one]) => one.join('\t')).join('\n')
            )
            event.preventDefault()
          }}
          onCellPaste={({ row, column }, event) => {
            const text = event.clipboardData.getData('text/plain')
            if (!props.onPaste) return row
            props.onPaste({ row, rowIdx: active.current?.rowIdx ?? 0, key: column.key }, text)
            // The caller spreads what was pasted: the grid is given the row it already had.
            return row
          }}
          onColumnResize={(column, width) =>
            props.onArrange(resized(arrangement, column.key, width))
          }
          onColumnsReorder={(from, to) => props.onArrange(reordered(arrangement, from, to))}
          onScroll={(event) => {
            const el = event.currentTarget
            if (el.scrollTop + el.clientHeight >= el.scrollHeight - NEAR) props.onEnd?.()
          }}
          {...props.edit}
        />
      </MenuContext.Provider>
      {bar}
    </div>
  )
}

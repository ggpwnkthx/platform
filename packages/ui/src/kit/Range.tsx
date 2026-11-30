/** @jsxImportSource react */
import {
  type ClipboardEvent,
  type Key,
  type MouseEvent,
  type RefObject,
  useCallback,
  useMemo,
  useState,
} from 'react'
import {
  Cell,
  type CellKeyboardEvent,
  type CellMouseEvent,
  type DataGridHandle,
  type RenderCellProps,
} from 'react-data-grid'

/**
 * A range of cells: a rectangle from the grid's own active cell to a head moved by the
 * shift key, by a click or by a drag; copied as TSV, and pasted as a change that is
 * staged. The grid has none of it: the library gives the active cell, its key and mouse
 * hooks, and the renderer the rectangle is drawn through.
 */
export interface Box {
  top: number
  bottom: number
  left: number
  right: number
}
interface At {
  rowIdx: number
  idx: number
}
const steps: Record<string, [number, number]> = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
}
const within = (n: number, low: number, high: number) => Math.min(Math.max(n, low), high)
const typing = (target: EventTarget) => (target as Element).matches('input, textarea, select')

export function useRange<Row>(props: {
  /** The grid, so that a head moved by the keys may be scrolled to. */
  grid: RefObject<DataGridHandle | null>
  /** Whether a range may be chosen at all. */
  enabled: boolean
  /** The rows the grid holds. */
  rowCount: number
  /** The first and last column a range may cover: the gutter and the picker are not one. */
  first: number
  last: number
  /** The value of a cell, as it is copied. */
  read(rowIdx: number, idx: number): string
  /** The pasted values: a change to a cell, staged as any other edit. */
  write(cells: { rowIdx: number; idx: number; text: string }[]): void
}) {
  const [range, setRange] = useState<{ anchor: At; head: At } | null>(null)
  const box = useMemo(
    (): Box | null =>
      range && props.enabled
        ? {
            top: Math.min(range.anchor.rowIdx, range.head.rowIdx),
            bottom: Math.max(range.anchor.rowIdx, range.head.rowIdx),
            left: Math.min(range.anchor.idx, range.head.idx),
            right: Math.max(range.anchor.idx, range.head.idx),
          }
        : null,
    [range, props.enabled]
  )
  const many = box !== null && (box.top !== box.bottom || box.left !== box.right)
  const inside = (at: At) => at.rowIdx >= 0 && at.idx >= props.first
  const extend = (head: At) =>
    setRange((was) =>
      was && (was.head.idx !== head.idx || was.head.rowIdx !== head.rowIdx)
        ? { anchor: was.anchor, head }
        : was
    )

  const onCellKeyDown = (args: { mode: 'ACTIVE' | 'EDIT' }, event: CellKeyboardEvent) => {
    if (args.mode !== 'ACTIVE' || !props.enabled) return
    // Ctrl+V on a cell would open the grid's editor; the paste is taken by the wrapper.
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'v')
      return event.preventGridDefault()
    const step = steps[event.key]
    if (!event.shiftKey || !step || !range) return
    event.preventGridDefault()
    event.preventDefault()
    const head = {
      rowIdx: within(range.head.rowIdx + step[0], 0, props.rowCount - 1),
      idx: within(range.head.idx + step[1], props.first, props.last),
    }
    extend(head)
    props.grid.current?.scrollToCell(head)
  }
  const onCellMouseDown = (
    args: { rowIdx: number; column: { idx: number } },
    event: CellMouseEvent
  ) => {
    const at = { idx: args.column.idx, rowIdx: args.rowIdx }
    if (event.shiftKey && range && inside(at)) {
      event.preventGridDefault()
      extend(at)
    } else setRange(inside(at) ? { anchor: at, head: at } : null)
  }
  const onActivePositionChange = (args: {
    rowIdx: number
    column: { idx: number } | undefined
  }) => {
    const at = { idx: args.column?.idx ?? -1, rowIdx: args.rowIdx }
    setRange(inside(at) ? { anchor: at, head: at } : null)
  }
  /** One listener for the drag, on the wrapper: the cell says where it is in `data-at`. */
  const onMouseOver = (event: MouseEvent) => {
    const cell =
      event.buttons === 1 ? (event.target as Element).closest<HTMLElement>('[data-at]') : null
    if (!cell) return
    const [rowIdx, idx] = cell.dataset.at!.split(':').map(Number) as [number, number]
    if (inside({ rowIdx, idx })) extend({ rowIdx, idx })
  }
  const onCopy = (event: ClipboardEvent) => {
    if (!box || typing(event.target)) return
    const lines: string[] = []
    for (let r = box.top; r <= box.bottom; r++) {
      const line: string[] = []
      for (let c = box.left; c <= box.right; c++)
        line.push(props.read(r, c).replace(/[\t\r\n]+/g, ' '))
      lines.push(line.join('\t'))
    }
    event.clipboardData.setData('text/plain', lines.join('\n'))
    event.preventDefault()
  }
  const onPaste = (event: ClipboardEvent) => {
    if (!box || typing(event.target)) return
    event.preventDefault()
    const lines = event.clipboardData
      .getData('text/plain')
      .replace(/\r?\n$/, '')
      .split(/\r?\n/)
      .map((line) => line.split('\t'))
    // One value fills the range; a block is laid from the range's top-left corner.
    const one = lines.length === 1 && lines[0]!.length === 1
    const height = one ? box.bottom - box.top + 1 : lines.length
    const width = one ? box.right - box.left + 1 : Math.max(...lines.map((l) => l.length))
    const cells: { rowIdx: number; idx: number; text: string }[] = []
    for (let r = 0; r < height && box.top + r < props.rowCount; r++)
      for (let c = 0; c < width && box.left + c <= props.last; c++)
        cells.push({
          rowIdx: box.top + r,
          idx: box.left + c,
          text: one ? lines[0]![0]! : (lines[r]![c] ?? ''),
        })
    props.write(cells)
    if (!one)
      setRange({
        anchor: { rowIdx: box.top, idx: box.left },
        head: {
          rowIdx: within(box.top + height - 1, 0, props.rowCount - 1),
          idx: within(box.left + width - 1, props.first, props.last),
        },
      })
  }
  const renderCell = useCallback(
    (key: Key, cell: RenderCellProps<Row, unknown>) => {
      const { rowIdx } = cell
      const { idx } = cell.column
      const lit =
        many && rowIdx >= box.top && rowIdx <= box.bottom && idx >= box.left && idx <= box.right
      return (
        <Cell
          key={key}
          {...cell}
          data-at={`${rowIdx}:${idx}`}
          className={lit ? 'kit-cell--range' : undefined}
        />
      )
    },
    [box, many]
  )
  return {
    /** The rectangle, when there is one worth drawing. */
    box: many ? box : null,
    /** What the grid is given: the keys, the mouse, and the renderer. */
    grid: { onCellKeyDown, onCellMouseDown, onActivePositionChange, renderers: { renderCell } },
    /** What the wrapper is given: the drag, the copy, and the paste. */
    wrapper: { onMouseOver, onCopy, onPaste },
  }
}

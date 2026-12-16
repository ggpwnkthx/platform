import { ActionIcon } from '@mantine/core'
import { GripVertical, MoveHorizontal } from 'lucide-react'
import {
  createContext,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react'
import { BoardCell } from './board.tsx'

/**
 * The board of a dashboard whose widgets are arranged by hand: a widget is dragged by its
 * handle to another place, and its edge is dragged to make it wider or narrower. The twelve
 * columns of the board show through while a widget is held, so that what a place is worth
 * can be seen.
 *
 * A drag is followed on the window rather than on the handle, for a widget that is moved
 * while it is held is a node moved in the page, and a handle that is moved may lose the
 * pointer it holds. Every gesture has its keys as well: the handle takes the arrow keys for
 * the place a widget stands in, and the edge takes them for its width.
 */

/** What is being done to a widget that is held. */
type Held = 'move' | 'span'

/** A place on the board: the key of the widget that stands in it, and how wide it is drawn. */
interface Cell {
  key: string
  span: number
}

/** A box on the page, as a cell or the board itself is measured. */
interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

/** Which of the cells a point of the page is in; nothing where it is between them. */
export function cellAt(cells: readonly Box[], x: number, y: number): number | null {
  for (const [at, cell] of cells.entries())
    if (x >= cell.left && x <= cell.right && y >= cell.top && y <= cell.bottom) return at
  return null
}

/**
 * How many of the twelve columns a point of the page is over: the column it falls in, with
 * half of the gap between two columns given to the one on the left of it, so that a pointer
 * over a gap is still over a column. Never fewer than one, nor more than twelve.
 */
export function columnsAt(board: { left: number; width: number }, gap: number, x: number): number {
  const pitch = (board.width + gap) / 12
  if (!(pitch > 0)) return 1
  return Math.max(1, Math.min(12, Math.ceil((x - board.left + gap / 2) / pitch)))
}

/** How far a key moves a widget along the board: left and up are earlier, right and down are later. */
const step = (key: string): number =>
  key === 'ArrowLeft' || key === 'ArrowUp'
    ? -1
    : key === 'ArrowRight' || key === 'ArrowDown'
      ? 1
      : 0

interface Arranging {
  /** The widget that is held, and what is being done to it; nothing while none is. */
  held: { key: string; kind: Held } | null
  /** Where a widget stands now. */
  place: (key: string) => number
  /** How wide a widget is drawn now, of the twelve columns. */
  width: (key: string) => number
  start: (kind: Held, key: string, event: ReactPointerEvent<HTMLElement>) => void
  moveTo: (key: string, to: number) => void
  spanTo: (key: string, span: number) => void
  /** A handle says which element it is, so that it keeps the focus through a move. */
  claim: (kind: Held, key: string, node: HTMLElement | null) => void
}

const Arranging = createContext<Arranging | null>(null)

/**
 * The board of a dashboard that is being arranged: one cell for each of the widgets given,
 * in the order they are given, and what follows them.
 */
export function ArrangeBoard({
  cells,
  move,
  span,
  children,
  after,
}: {
  cells: readonly Cell[]
  /** Moves the widget that stands at one place to another. */
  move: (from: number, to: number) => void
  /** Makes the widget at a place as wide as it is given, of the twelve columns. */
  span: (at: number, span: number) => void
  /** What stands in the cell at a place. */
  children: (at: number) => ReactNode
  /** What stands after the widgets, such as the place a widget is added from. */
  after?: ReactNode
}) {
  const board = useRef<HTMLDivElement>(null)
  const [held, setHeld] = useState<{ key: string; kind: Held } | null>(null)
  // What the board is now, for a gesture that was begun before it changed.
  const now = useRef({ cells, move, span })
  useEffect(() => {
    now.current = { cells, move, span }
  })
  const gesture = useRef<{ key: string; kind: Held; gap: number } | null>(null)
  const handles = useRef(new Map<string, HTMLElement>())

  /** A handle that is moved in the page may lose the focus: it is given back once it has moved. */
  const refocus = useCallback((kind: Held, key: string) => {
    requestAnimationFrame(() => handles.current.get(`${kind}:${key}`)?.focus())
  }, [])

  const follow = useCallback((event: PointerEvent) => {
    const held = gesture.current
    const node = board.current
    if (!held || !node) return
    const { cells, move, span } = now.current
    const from = cells.findIndex((cell) => cell.key === held.key)
    if (from < 0) return
    if (held.kind === 'span') {
      const box = node.getBoundingClientRect()
      const next = columnsAt({ left: box.left, width: box.width }, held.gap, event.clientX)
      if (next !== cells[from]!.span) span(from, next)
      return
    }
    // A cell is a widget's cell by its key: the place a widget is added from is none.
    const nodes = [...node.querySelectorAll<HTMLElement>('[data-cell]')]
    const over = cellAt(
      nodes.map((cell) => cell.getBoundingClientRect()),
      event.clientX,
      event.clientY
    )
    const key = over === null ? undefined : nodes[over]?.dataset.cell
    const to = key === undefined ? -1 : cells.findIndex((cell) => cell.key === key)
    if (to >= 0 && to !== from) move(from, to)
  }, [])

  const stop = useCallback(() => {
    gesture.current = null
    setHeld(null)
    window.removeEventListener('pointermove', follow)
    window.removeEventListener('pointerup', stop)
    window.removeEventListener('pointercancel', stop)
  }, [follow])

  const start = useCallback(
    (kind: Held, key: string, event: ReactPointerEvent<HTMLElement>) => {
      if (event.button !== 0 || !board.current) return
      // A drag is not a click on what is under the pointer, and chooses no text.
      event.preventDefault()
      gesture.current = {
        key,
        kind,
        gap: parseFloat(getComputedStyle(board.current).columnGap) || 0,
      }
      setHeld({ key, kind })
      window.addEventListener('pointermove', follow)
      window.addEventListener('pointerup', stop)
      window.addEventListener('pointercancel', stop)
    },
    [follow, stop]
  )

  // A board that goes while a widget is held lets go of it.
  useEffect(() => stop, [stop])

  const value: Arranging = {
    held,
    place: (key) => now.current.cells.findIndex((cell) => cell.key === key),
    width: (key) => now.current.cells.find((cell) => cell.key === key)?.span ?? 12,
    start,
    moveTo: (key, to) => {
      const { cells, move } = now.current
      const from = cells.findIndex((cell) => cell.key === key)
      if (from < 0 || to < 0 || to >= cells.length || to === from) return
      move(from, to)
      refocus('move', key)
    },
    spanTo: (key, span) => {
      const { cells, span: set } = now.current
      const at = cells.findIndex((cell) => cell.key === key)
      if (at < 0) return
      const next = Math.max(1, Math.min(12, span))
      if (next === cells[at]!.span) return
      set(at, next)
      refocus('span', key)
    },
    claim: (kind, key, node) => {
      if (node) handles.current.set(`${kind}:${key}`, node)
      else handles.current.delete(`${kind}:${key}`)
    },
  }

  return (
    <Arranging.Provider value={value}>
      <div
        ref={board}
        className={held ? 'dashboard-board dashboard-board-arranging' : 'dashboard-board'}
      >
        {cells.map((cell, at) => (
          <BoardCell
            key={cell.key}
            span={cell.span}
            cell={cell.key}
            held={held?.key === cell.key ? held.kind : undefined}
          >
            {children(at)}
          </BoardCell>
        ))}
        {after}
      </div>
    </Arranging.Provider>
  )
}

/** The handle a widget is dragged by: its place among the widgets, earlier or later. */
export function DragHandle({ cellKey, name }: { cellKey: string; name: string }) {
  const board = useContext(Arranging)
  if (!board) return null
  const held = board.held?.key === cellKey && board.held.kind === 'move'
  return (
    <ActionIcon
      ref={(node) => board.claim('move', cellKey, node)}
      className="dashboard-handle"
      size="sm"
      variant={held ? 'light' : 'subtle'}
      aria-label={`Move ${name}`}
      onPointerDown={(event) => board.start('move', cellKey, event)}
      onKeyDown={(event) => {
        const by = step(event.key)
        if (!by) return
        event.preventDefault()
        board.moveTo(cellKey, board.place(cellKey) + by)
      }}
    >
      <GripVertical size={14} />
    </ActionIcon>
  )
}

/** The edge a widget is made wider or narrower by: its width, of the twelve columns. */
export function ResizeHandle({ cellKey, name }: { cellKey: string; name: string }) {
  const board = useContext(Arranging)
  if (!board) return null
  const held = board.held?.key === cellKey && board.held.kind === 'span'
  const width = board.width(cellKey)
  return (
    <ActionIcon
      ref={(node) => board.claim('span', cellKey, node)}
      className="dashboard-handle dashboard-edge"
      size="sm"
      variant={held ? 'light' : 'subtle'}
      aria-label={`Change the width of ${name}`}
      onPointerDown={(event) => board.start('span', cellKey, event)}
      onKeyDown={(event) => {
        const by = step(event.key)
        if (by) {
          event.preventDefault()
          board.spanTo(cellKey, width + by)
          return
        }
        if (event.key === 'Home' || event.key === 'End') {
          event.preventDefault()
          board.spanTo(cellKey, event.key === 'Home' ? 1 : 12)
        }
      }}
    >
      <MoveHorizontal size={14} />
    </ActionIcon>
  )
}

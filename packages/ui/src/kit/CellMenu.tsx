/** @jsxImportSource react */
import { useEffect, useRef, useState } from 'react'
import { MenuList } from './menu.tsx'
import { usePopover } from './popover.ts'

/**
 * A cell's own menu: what may be done to the value it holds. It has no button of its
 * own: the cell opens it, with the browser's own context menu or with the key that
 * opens a menu everywhere else. The menu stands under the cell it belongs to.
 */
export function CellMenu(props: {
  /** The cell the menu belongs to: the menu stands under it. */
  at: HTMLElement | null
  items: { said: string; onClick?(): void; disabled?: boolean }[]
  onClose(): void
}) {
  const { anchor, popover, openIt, closeIt } = usePopover()
  const items = useRef<(HTMLButtonElement | null)[]>([])
  // The menu opens when the cell it belongs to is named, and it is placed under it.
  useEffect(() => {
    if (!props.at) return
    anchor.current = props.at
    openIt()
  }, [props.at, anchor, openIt])
  const walk = (by: number) => {
    const now = items.current.indexOf(document.activeElement as HTMLButtonElement)
    const next = Math.max(
      0,
      Math.min(
        items.current.length - 1,
        now < 0 ? (by > 0 ? 0 : items.current.length - 1) : now + by
      )
    )
    items.current[next]?.focus()
  }
  return (
    <div ref={popover} popover="auto" className="kit-popover" onToggle={() => undefined}>
      <MenuList
        label="The cell"
        items={props.items}
        refs={items}
        walk={walk}
        onClose={() => {
          closeIt()
          props.onClose()
        }}
      />
    </div>
  )
}

/**
 * The menu of a cell: which cell holds it open, and how it is opened. The cell opens it
 * with the browser's own context menu, or with the key that opens a menu everywhere else.
 */
export function useCellMenu<Row>(props: {
  /** The row the cell holds, and the column it is of. */
  of(rowIdx: number, idx: number): { row: Row; column: string } | null
  /** The cell as the element it is: the menu stands under it. */
  at(rowIdx: number, idx: number): HTMLElement | null
  /** What the menu of that cell may do. */
  items(row: Row, column: string): { said: string; onClick?(): void; disabled?: boolean }[]
}) {
  const [menu, setMenu] = useState<{ row: Row; column: string; at: HTMLElement | null } | null>(
    null
  )
  const open = (rowIdx: number, idx: number) => {
    const cell = props.of(rowIdx, idx)
    if (!cell) return
    setMenu({ ...cell, at: props.at(rowIdx, idx) })
  }
  /** The browser's own context menu opens the menu of the cell. */
  const onContextMenu = (args: { rowIdx: number; column: { idx: number } }) =>
    open(args.rowIdx, args.column.idx)
  /** And so does the key that opens a menu everywhere else. */
  const onKeyDown = (
    args: { mode: 'ACTIVE' | 'EDIT'; rowIdx: number; column?: { idx: number } },
    event: { key: string; shiftKey: boolean; preventGridDefault(): void; preventDefault(): void }
  ) => {
    if (args.mode !== 'ACTIVE' || !args.column) return
    if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return
    event.preventGridDefault()
    event.preventDefault()
    open(args.rowIdx, args.column.idx)
  }
  return { menu, open, close: () => setMenu(null), onContextMenu, onKeyDown }
}

/** @jsxImportSource react */
import { useEffect, useRef, useState } from 'react'
import { popoverState, usePopover } from './popover.ts'
import type { Sealed } from './sealed.ts'

/**
 * A menu: a button and the things it does. The menu is the browser's own popover.
 *
 * The focus goes to the first thing the menu does when it opens, and the arrow keys walk
 * the menu from there, as a menu is walked everywhere else. Escape closes it, and the
 * browser gives the focus back to the button that opened it.
 */
export function Menu(
  props: Sealed & {
    label: string
    /** What the button says of itself, when the words on it do not. */
    aria?: string
    items: { said: string; onClick?(): void; disabled?: boolean }[]
    kind?: 'primary' | 'secondary' | 'ghost'
  }
) {
  const [open, setOpen] = useState(false)
  const { anchor, popover, openIt, closeIt } = usePopover()
  const { items, walk } = useWalk(open)
  return (
    <div className="kit-menu">
      <button
        type="button"
        ref={(one) => {
          anchor.current = one
        }}
        className={`kit-button kit-button--${props.kind ?? 'ghost'}`}
        aria-label={props.aria}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => (open ? closeIt() : openIt())}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault()
            openIt()
          }
        }}
      >
        {props.label}
      </button>
      <div
        ref={popover}
        popover="auto"
        className="kit-popover"
        onToggle={(event) => setOpen(popoverState(event))}
      >
        <MenuList
          label={props.label}
          items={props.items}
          refs={items}
          walk={walk}
          onClose={closeIt}
        />
      </div>
    </div>
  )
}

/**
 * The things a menu does: a list, walked by the arrow keys as a menu is walked
 * everywhere else. The first thing is given the focus when the menu opens.
 */
export function MenuList(props: {
  label: string
  items: { said: string; onClick?(): void; disabled?: boolean }[]
  /** The items of the list, so that the walk may find them. */
  refs: React.RefObject<(HTMLButtonElement | null)[]>
  /** The arrow keys walk the list: this walks it. */
  walk(by: number): void
  onClose(): void
}) {
  const items = props.refs
  return (
    <ul
      className="kit-list"
      role="menu"
      aria-label={props.label}
      onKeyDown={(event) => {
        if (event.key === 'ArrowDown') {
          event.preventDefault()
          props.walk(1)
        }
        if (event.key === 'ArrowUp') {
          event.preventDefault()
          props.walk(-1)
        }
        if (event.key === 'Home') items.current[0]?.focus()
        if (event.key === 'End') items.current[items.current.length - 1]?.focus()
      }}
    >
      {props.items.map((item, at) => (
        <li key={item.said} role="none">
          <button
            type="button"
            role="menuitem"
            ref={(one) => {
              items.current[at] = one
            }}
            className="kit-list__item kit-list__item--menu"
            disabled={item.disabled}
            onClick={() => {
              item.onClick?.()
              props.onClose()
            }}
          >
            {item.said}
          </button>
        </li>
      ))}
    </ul>
  )
}

/**
 * The walk of a menu's own items: the arrow keys move from the one that has the focus to
 * the one beside it, and the first thing of the menu is given the focus when it opens.
 */
export function useWalk(open: boolean) {
  const items = useRef<(HTMLButtonElement | null)[]>([])
  useEffect(() => {
    if (!open) return
    items.current.find((one) => one && !one.disabled)?.focus()
  }, [open])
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
  return { items, walk }
}

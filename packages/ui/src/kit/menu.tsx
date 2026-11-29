/** @jsxImportSource react */
import { useState } from 'react'
import { popoverState, usePopover } from './popover.ts'
import type { Sealed } from './sealed.ts'

/** A menu: a button and the things it does. The menu is the browser's own popover. */
export function Menu(
  props: Sealed & {
    label: string
    /** What the button says of itself, when the words on it do not. */
    aria?: string
    items: { said: string; onClick(): void; disabled?: boolean }[]
    kind?: 'primary' | 'secondary' | 'ghost'
  }
) {
  const [open, setOpen] = useState(false)
  const { anchor, popover, openIt, closeIt } = usePopover()
  return (
    <div className="kit-menu">
      <button
        type="button"
        ref={anchor}
        className={`kit-button kit-button--${props.kind ?? 'ghost'}`}
        aria-label={props.aria}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => (open ? closeIt() : openIt())}
      >
        {props.label}
      </button>
      <div
        ref={popover}
        popover="auto"
        className="kit-popover"
        onToggle={(event) => setOpen(popoverState(event))}
      >
        <ul className="kit-list" role="menu" aria-label={props.label}>
          {props.items.map((item) => (
            <li key={item.said} role="none">
              <button
                type="button"
                role="menuitem"
                className="kit-list__item kit-list__item--menu"
                disabled={item.disabled}
                onClick={() => {
                  item.onClick()
                  closeIt()
                }}
              >
                {item.said}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

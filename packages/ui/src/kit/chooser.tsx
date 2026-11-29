/** @jsxImportSource react */
import { useId, useState } from 'react'
import { popoverState, usePopover } from './popover.ts'
import type { Sealed } from './sealed.ts'

/**
 * A chooser: a button that says what is chosen, and a popover that lists the choices.
 * The list is a listbox: the arrow keys walk it, Enter takes what is walked to, and
 * Escape closes it and gives the focus back to the button.
 */
export function Chooser(
  props: Sealed & {
    label: string
    value: string
    choices: readonly (readonly [value: string, said: string])[]
    onChange(value: string): void
    locked?: boolean
    /**
     * When the chooser holds several rows at once: the value is the list of them, joined
     * by commas, and a choice is added to the list or taken from it. The list stays open,
     * for the reader may take several.
     */
    many?: boolean
    /**
     * When the chooser stands in a cell of the grid: the label is the name of the button
     * itself, and the field is the cell's own height.
     */
    bare?: boolean
  }
) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const { anchor, popover, open, setOpen, openIt, closeIt } = usePopover()
  const id = useId()
  const held = props.many ? (props.value ? props.value.split(',') : []) : []
  const said = props.many
    ? held.map((one) => props.choices.find(([value]) => value === one)?.[1] ?? one).join(', ')
    : (props.choices.find(([value]) => value === props.value)?.[1] ?? props.value)
  const list = props.choices.filter(([, one]) => one.toLowerCase().includes(query.toLowerCase()))
  const walk = (by: number) => setActive((at) => Math.max(0, Math.min(list.length - 1, at + by)))
  const take = (value: string) => {
    if (props.many) {
      const next = held.includes(value) ? held.filter((one) => one !== value) : [...held, value]
      props.onChange(next.join(','))
      return
    }
    props.onChange(value)
    closeIt()
    setQuery('')
  }
  return (
    <div className={props.bare ? 'kit-field kit-field--bare' : 'kit-field'}>
      {props.bare ? null : (
        <span className="kit-field__label" id={`${id}-label`}>
          {props.label}
        </span>
      )}
      <button
        type="button"
        ref={anchor}
        className="kit-input kit-chooser"
        aria-haspopup="listbox"
        // The name of the button is its label and what it holds, said in one string. It is not
        // `aria-labelledby` over the label and the value: the value is inside the button, and
        // a name computed from a control's own descendant is a recursion Firefox's renderer
        // does not survive (the row of a table, read by axe in Firefox, crashed the page).
        aria-label={props.bare ? props.label : `${props.label} ${said}`.trim()}
        aria-expanded={open}
        disabled={props.locked}
        onClick={() => (open ? closeIt() : openIt())}
      >
        <span id={`${id}-value`}>{said}</span>
      </button>
      <div
        ref={popover}
        popover="auto"
        className="kit-popover"
        onToggle={(event) => setOpen(popoverState(event))}
      >
        <input
          className="kit-input"
          value={query}
          placeholder="Find"
          aria-label="Find"
          onChange={(event) => {
            setQuery(event.target.value)
            setActive(0)
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') walk(1)
            if (event.key === 'ArrowUp') walk(-1)
            if (event.key === 'Enter' && list[active]) take(list[active]![0])
          }}
        />
        <ul className="kit-list" role="listbox" aria-label={props.label}>
          {list.map(([value, one], at) => (
            <li
              key={value}
              role="option"
              aria-selected={props.many ? held.includes(value) : at === active}
              className={at === active ? 'kit-list__item kit-list__item--active' : 'kit-list__item'}
              onClick={() => take(value)}
              onMouseEnter={() => setActive(at)}
            >
              {one}
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

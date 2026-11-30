/** @jsxImportSource react */
import { useEffect, useId, useRef, useState } from 'react'
import { popoverState, usePopover } from './popover.ts'
import type { Sealed } from './sealed.ts'

/**
 * A chooser: a button that says what is chosen, and a popover that lists the choices.
 * The list is a listbox: the arrow keys walk it, Enter takes what is walked to, and
 * Escape closes it and gives the focus back to the button.
 *
 * The button is a combobox and the field that finds is one too: the walk is said with
 * `aria-activedescendant`, so a reader who does not see the page is told which choice the
 * arrows are on. The button opens the list with the arrow keys as well as with a click,
 * and the focus goes to the field that finds, where the reader may type.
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
  const find = useRef<HTMLInputElement>(null)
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
  // The list opens with the focus in the field that finds, and the walk starts at the top.
  useEffect(() => {
    if (!open) return
    setActive(0)
    find.current?.focus()
  }, [open])
  const optionId = (at: number) => `${id}-option-${at}`
  return (
    <div className={props.bare ? 'kit-field kit-field--bare' : 'kit-field'}>
      {props.bare ? null : (
        <span className="kit-field__label" id={`${id}-label`}>
          {props.label}
        </span>
      )}
      <button
        type="button"
        ref={(one) => {
          anchor.current = one
        }}
        className="kit-input kit-chooser"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        // The name of the button is its label and what it holds, said in one string. It is not
        // `aria-labelledby` over the label and the value: the value is inside the button, and
        // a name computed from a control's own descendant is a recursion Firefox's renderer
        // does not survive (the row of a table, read by axe in Firefox, crashed the page).
        aria-label={props.bare ? props.label : `${props.label} ${said}`.trim()}
        disabled={props.locked}
        onClick={() => (open ? closeIt() : openIt())}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            openIt()
          }
        }}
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
          ref={find}
          className="kit-input"
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={list[active] ? optionId(active) : undefined}
          aria-label={`Find ${props.label}`}
          value={query}
          placeholder="Find"
          onChange={(event) => {
            setQuery(event.target.value)
            setActive(0)
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') walk(1)
            if (event.key === 'ArrowUp') walk(-1)
            if (event.key === 'Home') setActive(0)
            if (event.key === 'End') setActive(Math.max(0, list.length - 1))
            if (event.key === 'Enter' && list[active]) take(list[active]![0])
          }}
        />
        <ul className="kit-list" role="listbox" id={`${id}-list`} aria-label={props.label}>
          {list.map(([value, one], at) => (
            <li
              key={value}
              id={optionId(at)}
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

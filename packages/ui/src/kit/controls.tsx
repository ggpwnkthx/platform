/** @jsxImportSource react */
import { useId } from 'react'
import type { ReactNode } from 'react'
import type { Sealed } from './sealed.ts'
import { Locked } from './icons.tsx'

/** A button: primary, secondary or ghost. It says what it does; it carries no words of its own. */
export function Button(
  props: Sealed & {
    children: ReactNode
    onClick?: () => void
    kind?: 'primary' | 'secondary' | 'ghost' | 'danger'
    disabled?: boolean
    title?: string
  }
) {
  return (
    <button
      type="button"
      className={`kit-button kit-button--${props.kind ?? 'secondary'}`}
      onClick={props.onClick}
      disabled={props.disabled}
      title={props.title}
    >
      {props.children}
    </button>
  )
}

/** A field: a label and what it holds. The label is the field's name, for every tool. */
export function Input(
  props: Sealed & {
    label: string
    value: string
    onChange(value: string): void
    locked?: boolean
    note?: string
    type?: 'text' | 'number' | 'date' | 'time' | 'datetime-local' | 'password'
  }
) {
  const id = useId()
  return (
    <div className="kit-field">
      <label className="kit-field__label" htmlFor={id}>
        {props.label}
      </label>
      <input
        id={id}
        className="kit-input"
        type={props.type ?? 'text'}
        value={props.value}
        readOnly={props.locked}
        aria-describedby={props.note ? `${id}-note` : undefined}
        onChange={(event) => props.onChange(event.target.value)}
      />
      {props.note ? (
        <span className="kit-field__note" id={`${id}-note`}>
          {props.note}
        </span>
      ) : null}
    </div>
  )
}

/** A choice of the ones there are: the browser's own select, and its own list. */
export function Select(
  props: Sealed & {
    label: string
    value: string
    choices: readonly (readonly [value: string, said: string])[]
    onChange(value: string): void
    locked?: boolean
  }
) {
  const id = useId()
  const held = props.choices.some(([value]) => value === props.value)
  return (
    <div className="kit-field">
      <label className="kit-field__label" htmlFor={id}>
        {props.label}
      </label>
      <select
        id={id}
        className="kit-input"
        value={props.value}
        disabled={props.locked}
        onChange={(event) => props.onChange(event.target.value)}
      >
        {/* A value the list does not hold — none yet, or one read before the list — keeps its place. */}
        {!held ? <option value={props.value}>{props.value}</option> : null}
        {props.choices.map(([value, said]) => (
          <option key={value} value={value}>
            {said}
          </option>
        ))}
      </select>
    </div>
  )
}

/** A longer text: what a column holds in paragraphs, and a document in its own words. */
export function Text(
  props: Sealed & {
    label: string
    value: string
    onChange(value: string): void
    rows?: number
    locked?: boolean
  }
) {
  const id = useId()
  return (
    <div className="kit-field">
      <label className="kit-field__label" htmlFor={id}>
        {props.label}
      </label>
      <textarea
        id={id}
        className="kit-input kit-text"
        rows={props.rows ?? 3}
        value={props.value}
        readOnly={props.locked}
        onChange={(event) => props.onChange(event.target.value)}
      />
    </div>
  )
}

/**
 * A field the reader may read and not write: its value, and the lock that says so. It is
 * not an input, because the reader may not write it.
 */
export function ReadOnly(
  props: Sealed & {
    label: string
    value: ReactNode
  }
) {
  const id = useId()
  return (
    <div className="kit-field">
      <label className="kit-field__label" htmlFor={id}>
        {props.label}
      </label>
      <div className="kit-field__held" id={id}>
        {props.value}
        <Locked />
      </div>
    </div>
  )
}

/**
 * A boolean that may not be set at all: yes, no, or nothing said. "Nothing said" is not
 * the same as no, and the form tells them apart.
 */
export function Check(
  props: Sealed & {
    label: string
    value: boolean | null
    onChange(value: boolean | null): void
    locked?: boolean
  }
) {
  const id = useId()
  const said = props.value === null ? 'not set' : props.value ? 'yes' : 'no'
  return (
    <div className="kit-field kit-field--check">
      <span className="kit-field__label" id={`${id}-label`}>
        {props.label}
      </span>
      <div className="kit-check" role="group" aria-labelledby={`${id}-label`}>
        {(['yes', 'no', 'not set'] as const).map((choice) => (
          <button
            key={choice}
            type="button"
            className="kit-check__choice"
            aria-pressed={said === choice}
            disabled={props.locked}
            onClick={() => props.onChange(choice === 'not set' ? null : choice === 'yes')}
          >
            {choice}
          </button>
        ))}
      </div>
    </div>
  )
}

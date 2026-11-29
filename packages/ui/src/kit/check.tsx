/** @jsxImportSource react */
import { useId } from 'react'
import type { Sealed } from './sealed.ts'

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

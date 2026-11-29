import { Check, Input, Select, Text } from '../kit/controls.tsx'
import { File } from '../kit/File.tsx'

/**
 * A field of a form, as a kind describes it: data, never markup. The generator turns it
 * into one of the kit's inputs, and the store holds what it holds.
 */
export interface Field {
  name: string
  label: string
  /** How the field is offered. */
  kind: 'text' | 'long' | 'number' | 'choice' | 'boolean' | 'file'
  /** The words it may be, for a choice. */
  choices?: string[]
  /** The kinds of file the picker offers, for a file. */
  accept?: string
  /** Whether it may not be empty. */
  required?: boolean
  /** What is said under it. */
  note?: string
}

const said = (value: unknown) =>
  value === null || value === undefined
    ? ''
    : typeof value === 'object'
      ? JSON.stringify(value)
      : String(value)

/** The input of a field: the kit's, and only the kit's. */
export function inputOf(field: Field, value: unknown, set: (value: unknown) => void) {
  switch (field.kind) {
    case 'long':
      return <Text label={field.label} value={said(value)} onChange={set} />
    case 'number':
      return (
        <Input
          label={field.label}
          value={said(value)}
          type="number"
          note={field.note}
          onChange={(text) => set(text === '' ? null : Number(text))}
        />
      )
    case 'choice':
      return (
        <Select
          label={field.label}
          value={said(value)}
          choices={(field.choices ?? []).map((choice) => [choice, choice] as const)}
          onChange={set}
        />
      )
    case 'boolean':
      return (
        <Check
          label={field.label}
          value={value === null || value === undefined ? null : !!value}
          onChange={set}
        />
      )
    case 'file':
      return <File label={field.label} accept={field.accept} onRead={set} />
    default:
      return <Input label={field.label} value={said(value)} note={field.note} onChange={set} />
  }
}

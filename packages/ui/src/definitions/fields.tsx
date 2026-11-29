import { Input, Select, Text } from '../kit/controls.tsx'
import { Check } from '../kit/check.tsx'
import { Chooser } from '../kit/chooser.tsx'
import { File } from '../kit/File.tsx'

/**
 * A field of a form, as a kind describes it: data, never markup. The generator turns it
 * into one of the kit's inputs, and the store holds what it holds.
 */
export interface Field {
  name: string
  label: string
  /** How the field is offered. */
  kind: 'text' | 'long' | 'number' | 'choice' | 'chooser' | 'boolean' | 'file'
  /** The words it may be: the value, and what it is called. */
  choices?: readonly (readonly [value: string, said: string])[]
  /** Whether the chooser holds several at once, joined by commas. */
  many?: boolean
  /** The kinds of file the picker offers, for a file. */
  accept?: string
  /** Whether it may not be empty. */
  required?: boolean
  /** Whether it is shown and not changed: the reader may read it, and not write it. */
  locked?: boolean
  /** What is said under it. */
  note?: string
}

/** The words a choice may be, each called by its own name. */
export const choices = (...words: string[]) => words.map((word) => [word, word] as const)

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
      return <Text label={field.label} value={said(value)} locked={field.locked} onChange={set} />
    case 'number':
      return (
        <Input
          label={field.label}
          value={said(value)}
          type="number"
          note={field.note}
          locked={field.locked}
          onChange={(text) => set(text === '' ? null : Number(text))}
        />
      )
    case 'choice':
      return (
        <Select
          label={field.label}
          value={said(value)}
          choices={field.choices ?? []}
          locked={field.locked}
          onChange={set}
        />
      )
    case 'chooser':
      return (
        <Chooser
          label={field.label}
          value={said(value)}
          choices={field.choices ?? []}
          many={field.many}
          locked={field.locked}
          onChange={set}
        />
      )
    case 'boolean':
      return (
        <Check
          label={field.label}
          value={value === null || value === undefined ? null : !!value}
          locked={field.locked}
          onChange={set}
        />
      )
    case 'file':
      return <File label={field.label} accept={field.accept} onRead={set} />
    default:
      return (
        <Input
          label={field.label}
          value={said(value)}
          note={field.note}
          locked={field.locked}
          onChange={set}
        />
      )
  }
}

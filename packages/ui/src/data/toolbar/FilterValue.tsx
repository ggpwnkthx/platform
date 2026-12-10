import { Box, MultiSelect, NumberInput, Select, TagsInput, TextInput } from '@mantine/core'
import { DateInput, TimeInput } from '@mantine/dates'
import type { Operator } from '@platform/core'
import { TargetPicker } from '../Picker.tsx'
import type { Field } from '../records.ts'
import { control } from '../../ui/controls.tsx'
import { editorOf, listed } from './filter.ts'

/** The lists of a value's input are kept inside the filter, as the lists of its other choices are. */
const inside = { withinPortal: false }
const yesNo = [
  { value: 'true', label: 'Yes' },
  { value: 'false', label: 'No' },
]

/** What a condition holds, as the list of words its inputs of many values hold. */
const held = (value: unknown): string[] =>
  [value]
    .flat()
    .filter((one) => one !== null && one !== undefined && one !== '')
    .map(String)

/**
 * The value of a condition, written with the input of what is asked: the rows a relation
 * reaches are picked by name, a column held to a few values is chosen among them, a number
 * is a number, a day is picked from a calendar, and several values are a list of them.
 * Only what is words is written as words.
 */
export function FilterValue({
  field,
  op,
  value,
  onChange,
}: {
  field: Field | undefined
  op: Operator
  value: unknown
  onChange: (value: unknown) => void
}) {
  const editor = editorOf(field, op)
  if (!editor) return null
  const common = { ...control, 'aria-label': 'Value', flex: 1, miw: 0 } as const
  const one = held(value)[0] ?? ''
  switch (editor) {
    case 'rows': {
      const many = listed(op)
      return (
        <Box flex={1} miw={0}>
          <TargetPicker
            target={field!.reach!.target}
            single={!many}
            value={many ? held(value) : held(value).slice(0, 1)}
            onChange={(ids) => onChange(many ? ids : (ids[0] ?? ''))}
            ariaLabel="Rows"
            size={control.size}
            placeholder={many ? 'Find rows by name' : 'Find a row by name'}
            withinPortal={false}
          />
        </Box>
      )
    }
    case 'choice':
      return (
        <Select
          {...common}
          comboboxProps={inside}
          searchable={field!.choices!.length > 8}
          placeholder="Choose a value"
          data={[...field!.choices!]}
          value={one || null}
          onChange={(next) => onChange(next ?? '')}
        />
      )
    case 'choices':
      return (
        <MultiSelect
          {...common}
          comboboxProps={inside}
          searchable={field!.choices!.length > 8}
          placeholder={held(value).length ? undefined : 'Choose values'}
          data={[...field!.choices!]}
          value={held(value)}
          onChange={onChange}
        />
      )
    case 'list':
      return (
        <TagsInput
          {...common}
          comboboxProps={inside}
          splitChars={[',']}
          placeholder={held(value).length ? undefined : 'A value, then Enter'}
          value={held(value)}
          onChange={onChange}
        />
      )
    case 'number':
      return (
        <NumberInput
          {...common}
          hideControls
          placeholder="A number"
          value={typeof value === 'number' ? value : one}
          onChange={onChange}
        />
      )
    case 'boolean':
      return (
        <Select
          {...common}
          comboboxProps={inside}
          placeholder="Yes or no"
          data={yesNo}
          value={one || null}
          onChange={(next) => onChange(next === null ? '' : next === 'true')}
        />
      )
    case 'date':
      return (
        <DateInput
          {...common}
          popoverProps={inside}
          valueFormat="YYYY-MM-DD"
          placeholder="YYYY-MM-DD"
          value={one || null}
          onChange={(next) => onChange(next ?? '')}
        />
      )
    case 'moment':
      // A moment is written as a day is, with its time after it: the calendar gives the day.
      return (
        <DateInput
          {...common}
          popoverProps={inside}
          valueFormat="YYYY-MM-DD HH:mm"
          withTime
          placeholder="YYYY-MM-DD HH:mm"
          value={one || null}
          onChange={(next) => onChange(next ?? '')}
        />
      )
    case 'time':
      return <TimeInput {...common} value={one} onChange={(e) => onChange(e.currentTarget.value)} />
    default:
      return (
        <TextInput
          {...common}
          value={Array.isArray(value) ? value.join(', ') : String(value ?? '')}
          onChange={(e) => onChange(e.currentTarget.value)}
        />
      )
  }
}

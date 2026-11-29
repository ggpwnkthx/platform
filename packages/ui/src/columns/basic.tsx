import type { Kind, Operator } from '@platform/core'
import { Check, Minus } from 'lucide-react'
import { Input, Text } from '../kit/controls.tsx'
import { Check as CheckField } from '../kit/check.tsx'
import { iconSize } from '../kit/marks.tsx'
import { registerColumnType } from './registry.ts'
import type { Column, ColumnType } from './types.ts'
import { grouped, minute, textOf } from './values.ts'
import { Clipped, Mono, Paragraph } from '../kit/values.tsx'

/** The column types the platform ships: one for each kind of column, and three for relations. */
const blankIsNull = (held: unknown) => (held === '' || held === undefined ? null : held)
const comparable: Operator[] = ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'is_null', 'not_null']
const ofKind = (kind: Kind) => (column: Omit<Column, 'type'>) => (column.kind === kind ? 10 : 0)
const long = (name: string) =>
  /(^|_)(body|notes?|description|content|summary|text|wording)$/.test(name)
/** The kinds PostgreSQL writes as text of its own shape. */
const writtenAs: Partial<Record<Kind, 'date' | 'time' | 'datetime-local'>> = {
  date: 'date',
  time: 'time',
  moment: 'datetime-local',
}
const written = (kind: Kind, label: string): ColumnType => {
  const toColumn = blankIsNull
  return {
    name: kind,
    label,
    claims: ofKind(kind),
    cell: ({ value, situation }) => (
      <Mono>{situation === 'list' ? minute(value) : textOf(value)}</Mono>
    ),
    input: (props) => (
      <Input
        label={props.label}
        value={textOf(props.value)}
        type={writtenAs[props.column.kind] ?? 'text'}
        onChange={(value) => props.set(toColumn(value))}
      />
    ),
    toColumn,
    operators: comparable,
  }
}
const number = (kind: 'integer' | 'number', label: string): ColumnType => ({
  name: kind,
  label,
  claims: ofKind(kind),
  numeric: true,
  cell: ({ value, situation }) => (
    <Mono>{situation === 'list' ? textOf(value) : grouped(value)}</Mono>
  ),
  input: (props) => (
    <Input
      label={props.label}
      value={props.value === null || props.value === undefined ? '' : String(props.value)}
      type="number"
      onChange={(value) => props.set(value === '' ? null : Number(value))}
    />
  ),
  toColumn: blankIsNull,
  operators: comparable,
})
const types: ColumnType[] = [
  {
    name: 'other',
    label: 'Any value',
    claims: () => 1,
    cell: ({ value, situation }) => (
      <Mono>{situation === 'list' ? <Clipped text={textOf(value)} /> : textOf(value)}</Mono>
    ),
    input: (props) => (
      <Input
        label={props.label}
        value={textOf(props.value)}
        onChange={(value) => props.set(blankIsNull(value))}
      />
    ),
    toColumn: blankIsNull,
    operators: ['contains', 'matches', 'eq', 'neq', 'is_null', 'not_null'],
  },
  {
    name: 'text',
    label: 'Text',
    claims: ofKind('text'),
    cell: ({ value, situation }) =>
      situation === 'list' ? <Clipped text={textOf(value)} /> : <Paragraph value={value} />,
    input: (props) =>
      long(props.column.name) && !props.op ? (
        <Text
          label={props.label}
          value={textOf(props.value)}
          onChange={(value) => props.set(blankIsNull(value))}
        />
      ) : (
        <Input
          label={props.label}
          value={textOf(props.value)}
          onChange={(value) => props.set(blankIsNull(value))}
        />
      ),
    toColumn: blankIsNull,
    operators: [
      'contains',
      'matches',
      'eq',
      'neq',
      'starts_with',
      'ends_with',
      'in',
      'not_in',
      'is_null',
      'not_null',
    ],
  },
  number('integer', 'Whole number'),
  number('number', 'Number'),
  {
    name: 'boolean',
    label: 'boolean',
    claims: ofKind('boolean'),
    cell: ({ value, situation }) =>
      situation === 'row' ? (
        value ? (
          'Yes'
        ) : (
          'No'
        )
      ) : value ? (
        <Check size={iconSize} aria-label="yes" />
      ) : (
        <Minus size={iconSize} aria-label="no" />
      ),
    input: (props) => (
      <CheckField
        label={props.label}
        value={props.value === null || props.value === undefined ? null : !!props.value}
        onChange={(value) => props.set(value)}
      />
    ),
    operators: ['eq', 'is_null', 'not_null'],
  },
  written('date', 'Date'),
  written('time', 'Time'),
  written('moment', 'Moment'),
  {
    ...written('uuid', 'UUID'),
    cell: ({ value, situation }) => (
      <Mono title={textOf(value)}>
        {situation === 'list' ? textOf(value).slice(0, 8) : textOf(value)}
      </Mono>
    ),
    operators: ['eq', 'neq', 'in', 'is_null', 'not_null'],
  },
]
for (const type of types) registerColumnType(type)

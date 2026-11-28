import { Select, Text } from '../kit/controls.tsx'
import { registerColumnType } from './registry.ts'
import type { Column } from './types.ts'
import type { ColumnType } from './types.ts'
import { textOf } from './values.ts'
import { Choice, Clipped, Document, Mono } from '../kit/values.tsx'

/** The column types that hold a document or a choice of words. */
const blankIsNull = (held: unknown) => (held === '' || held === undefined ? null : held)
const ofKind = (kind: string) => (column: Omit<Column, 'type'>) => (column.kind === kind ? 10 : 0)
const types: ColumnType[] = [
  {
    name: 'json',
    label: 'Document',
    claims: ofKind('json'),
    cell: ({ value, situation }) =>
      situation === 'list' ? (
        <Mono>
          <Clipped text={textOf(value)} />
        </Mono>
      ) : (
        <Document value={value} />
      ),
    input: (props) => (
      <Text
        label={props.label}
        value={typeof props.value === 'string' ? props.value : textOf(props.value)}
        onChange={(value) => {
          try {
            if (value.trim()) props.set(JSON.stringify(JSON.parse(value)))
            else props.set(null)
          } catch {
            props.set(value)
          }
        }}
      />
    ),
    toColumn: (held) =>
      typeof held === 'string'
        ? held.trim()
          ? JSON.stringify(JSON.parse(held))
          : null
        : held == null
          ? null
          : JSON.stringify(held),
    operators: ['contains', 'is_null', 'not_null'],
  },
  {
    name: 'choice',
    label: 'CHECK IN list',
    claims: (column) => (column.choices ? 20 : 0),
    cell: Choice,
    input: (props) => (
      <Select
        label={props.label}
        value={textOf(props.value)}
        choices={props.column.choices!.map((id) => [id, id] as const)}
        onChange={(value) => props.set(blankIsNull(value))}
      />
    ),
    toColumn: blankIsNull,
    operators: ['eq', 'neq', 'in', 'not_in', 'is_null', 'not_null'],
  },
]
for (const type of types) registerColumnType(type)

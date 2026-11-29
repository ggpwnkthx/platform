import type { Operator } from '@platform/core'
import { useQuery } from '@tanstack/react-query'
import { Input } from '../kit/controls.tsx'
import { Button } from '../kit/controls.tsx'
import { Chooser } from '../kit/chooser.tsx'
import { registerColumnType } from './registry.ts'
import { useRelated } from './drawer.tsx'
import type { CellProps, Column, ColumnType, InputProps } from './types.ts'
import { textOf } from './values.ts'
import { Mono } from '../kit/values.tsx'
import { rowsOf } from './related.ts'

/** The column types of a relation: a column that points at one row, and the rows a row is linked to. */
const blankIsNull = (held: unknown) => (held === '' || held === undefined ? null : held)
/** Whether the rows a column points at are found by their id, and may be read. */
const reads = (column: Column) => !column.relation || column.relation.target_column === 'id'
const target = (column: Column) => column.relation ?? column.link!.path
const many = (op?: Operator) =>
  !!op && ['in', 'not_in', 'has_any', 'has_none', 'has_all'].includes(op)

/** The rows a relation points at, as a chooser may choose from them. */
function Related(props: {
  column: Column
  label: string
  many: boolean
  value: unknown
  set(value: unknown): void
}) {
  const to = target(props.column)
  const rows = useQuery({
    queryKey: ['related', to.target_schema, to.target_table],
    queryFn: () => rowsOf(to.target_schema, to.target_table),
  })
  const choices = (rows.data ?? []).map((row) => [row.id, row.label] as const)
  const held = props.many ? (Array.isArray(props.value) ? props.value : []) : [props.value ?? '']
  if (!reads(props.column))
    return (
      <Input
        label={props.label}
        value={textOf(props.value)}
        onChange={(value) => props.set(value)}
      />
    )
  if (props.many)
    return (
      <Chooser
        label={props.label}
        value={held.join(',')}
        choices={choices}
        many
        onChange={(value) => props.set(value ? value.split(',') : [])}
      />
    )
  return (
    <Chooser
      label={props.label}
      value={textOf(props.value)}
      choices={choices}
      onChange={(value) => props.set(value)}
    />
  )
}

/** The name of the row a relation points at: the rows of that table are read once. */
function RelatedName(props: { column: Column; id: string }) {
  const to = target(props.column)
  const open = useRelated()
  const rows = useQuery({
    queryKey: ['related', to.target_schema, to.target_table],
    queryFn: () => rowsOf(to.target_schema, to.target_table),
  })
  const found = (rows.data ?? []).find((row) => row.id === props.id)
  // The row it points at is met where this row is: it opens in a drawer over the page.
  return (
    <Button
      kind="ghost"
      title="Open the row it points at"
      onClick={() => open({ schema: to.target_schema, table: to.target_table, id: props.id })}
    >
      {found?.label ?? props.id.slice(0, 8)}
    </Button>
  )
}

const types: ColumnType[] = [
  {
    name: 'relation',
    label: 'Relation',
    claims: (column) => (column.relation ? 30 : 0),
    cell: ({ column, value }: CellProps) =>
      reads(column) ? (
        <RelatedName column={column} id={textOf(value)} />
      ) : (
        <Mono>{textOf(value)}</Mono>
      ),
    input: (props: InputProps) => (
      <Related
        column={props.column}
        label={props.label}
        many={many(props.op)}
        value={props.value}
        set={props.set}
      />
    ),
    toColumn: blankIsNull,
    operators: ['eq', 'neq', 'in', 'not_in', 'is_null', 'not_null'],
  },
  {
    name: 'links',
    label: 'Links',
    claims: (column) => (column.link ? 30 : 0),
    cell: ({ column }: CellProps) => {
      // The links of a row live in another table; the cell says which.
      const to = target(column)
      return <Mono>{`${to.target_table}`}</Mono>
    },
    input: (props: InputProps) => (
      <Related column={props.column} label={props.label} many value={props.value} set={props.set} />
    ),
    operators: ['has_any', 'has_none', 'has_all'],
  },
]
for (const type of types) registerColumnType(type)

import { type Operator, madeLinkStatement } from '@platform/core'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Button, Input } from '../kit/controls.tsx'
import { Change } from '../kit/Change.tsx'
import { Chooser } from '../kit/chooser.tsx'
import { useColumns } from '../data/rows.ts'
import { inputOf, type Field } from '../definitions/fields.tsx'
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

/** The columns of a table as the fields of a form: what a new row of it may hold. */
const fieldsOf = (columns: Column[]): Field[] =>
  columns
    .filter((column) => column.column?.can_insert && !column.system && !column.computed)
    .map((column) => ({
      name: column.name,
      label: column.label,
      kind: column.choices?.length
        ? ('choice' as const)
        : column.kind === 'integer' || column.kind === 'number'
          ? ('number' as const)
          : ('text' as const),
      choices: column.choices ?? undefined,
    }))

/** The rows a relation points at, as a chooser may choose from them. */
function Related(props: {
  column: Column
  label: string
  many: boolean
  value: unknown
  set(value: unknown): void
  /** The row that holds this one: a row made here is linked to it, in its own transaction. */
  parent?: { id: string }
}) {
  const to = target(props.column)
  const rows = useQuery({
    queryKey: ['related', to.target_schema, to.target_table],
    queryFn: () => rowsOf(to.target_schema, to.target_table),
  })
  const choices = (rows.data ?? []).map((row) => [row.id, row.label] as const)
  const held = props.many ? (Array.isArray(props.value) ? props.value : []) : [props.value ?? '']
  // A row made here is linked to the row that holds it: the new row's id never leaves
  // the statement, and the link is written in the same breath.
  const path = props.column.link?.path
  const [making, setMaking] = useState(false)
  const columns = useColumns(`${to.target_schema}.${to.target_table}`)
  if (!reads(props.column))
    return (
      <Input
        label={props.label}
        value={textOf(props.value)}
        onChange={(value) => props.set(value)}
      />
    )
  const chooser = props.many ? (
    <Chooser
      label={props.label}
      value={held.join(',')}
      choices={choices}
      many
      onChange={(value) => props.set(value ? value.split(',') : [])}
    />
  ) : (
    <Chooser
      label={props.label}
      value={textOf(props.value)}
      choices={choices}
      onChange={(value) => props.set(value)}
    />
  )
  if (!props.many || !path || !props.parent) return chooser
  return (
    <>
      {chooser}
      <Button onClick={() => setMaking(true)}>A new {props.label}</Button>
      {making ? (
        <Change
          title={`A new ${props.label}`}
          open
          label="Make it"
          onClose={() => setMaking(false)}
          fields={fieldsOf(columns.data ?? [])}
          input={inputOf}
          statements={(form) => [
            madeLinkStatement({
              schema: to.target_schema,
              table: to.target_table,
              values: Object.fromEntries(
                Object.entries(form).filter(([, value]) => value !== '' && value !== null)
              ),
              link: {
                schema: path.schema,
                table: path.table,
                fk: path.fk,
                target: path.target,
                id: props.parent!.id,
              },
            }),
          ]}
        />
      ) : null}
    </>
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
        parent={props.parent}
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
      <Related
        column={props.column}
        label={props.label}
        many
        value={props.value}
        set={props.set}
        parent={props.parent}
      />
    ),
    operators: ['has_any', 'has_none', 'has_all'],
  },
]
for (const type of types) registerColumnType(type)

import { useEffect, useState } from 'react'
import type { Filter, Operator } from '@platform/core'
import type { Column } from '../columns/types.ts'
import { Button, Input, Select } from '../kit/controls.tsx'
import { Form } from '../kit/Page.tsx'
import { Pill } from '../kit/marks.tsx'

/** The words an operator is said by: a condition is read, not quoted. */
export const words: Record<string, string> = {
  eq: 'is',
  neq: 'is not',
  contains: 'contains',
  matches: 'matches',
  starts_with: 'starts with',
  ends_with: 'ends with',
  gt: 'is more than',
  gte: 'is at least',
  lt: 'is less than',
  lte: 'is at most',
  in: 'is one of',
  not_in: 'is not one of',
  is_null: 'is nothing',
  not_null: 'is not nothing',
}

/** The operators a condition may carry in the builder: the column's own, without the list. */
const shown = (operators: readonly string[]) =>
  operators.filter((one) => !['in', 'not_in', 'has_any', 'has_none', 'has_all'].includes(one))

/**
 * A condition as a key of its own: the column, the operator and the value. A condition
 * is said once in a filter, and the key of it is what tells one from another.
 */
export const keyOf = (condition: { column: string; op: string; value: unknown }) =>
  `${condition.column}|${condition.op}|${JSON.stringify(condition.value ?? null)}`

/**
 * A condition being written: a column, an operator, and a value. The operators are the
 * column's own.
 */
function Written(props: {
  columns: Column[]
  /** The column the filter opens on, when the reader named one. */
  start?: string
  onAdd(condition: { column: string; op: Operator; value: unknown }): void
}) {
  const [column, setColumn] = useState(props.start ?? props.columns[0]?.name ?? '')
  const [op, setOp] = useState<string>(
    props.columns.find((one) => one.name === (props.start ?? props.columns[0]?.name))?.type
      .operators[0] ?? 'eq'
  )
  const [value, setValue] = useState('')
  // The reader named a column: the filter opens on it.
  useEffect(() => {
    if (!props.start) return
    setColumn(props.start)
    setOp(props.columns.find((one) => one.name === props.start)?.type.operators[0] ?? 'eq')
  }, [props.start, props.columns])
  const held = props.columns.find((one) => one.name === column)
  const operators = shown(held?.type.operators ?? ['eq'])
  return (
    <>
      <Select
        label="Column"
        value={column}
        choices={props.columns.map((one) => [one.name, one.label] as const)}
        onChange={(name) => {
          setColumn(name)
          setOp(props.columns.find((one) => one.name === name)?.type.operators[0] ?? 'eq')
        }}
      />
      <Select
        label="Is"
        value={op}
        choices={operators.map((one) => [one, words[one] ?? one] as const)}
        onChange={setOp}
      />
      <Input label="Value" value={value} onChange={setValue} />
      <Button
        onClick={() => {
          const many = op === 'in' || op === 'not_in'
          props.onAdd({
            column,
            op: op as Operator,
            value: many ? value.split(',').map((one) => one.trim()) : value,
          })
        }}
      >
        Add the condition
      </Button>
    </>
  )
}

/**
 * The conditions of a filter: the groups of them. A group is asked with the others, and
 * every group is asked; within a group, all of the conditions are asked, or any one of
 * them is. A column may carry several conditions in a group.
 */
export function Filters(props: {
  /** The columns the reader may read: only those may be filtered by. */
  columns: Column[]
  /** The conditions of the address. */
  filter: Filter
  /** The conditions are changed: the address is written again. */
  onChange(filter: Filter): void
  /** The column the filter opens on, when the reader named one. */
  start?: string
  /** The condition is added: the filter is closed. */
  onClose?(): void
}) {
  const groups = props.filter.groups
  // A filter of no group is a group waiting to be written: the reader is shown the form
  // that writes the first condition.
  const list = groups.length ? groups : [{ any: false, conditions: [] }]
  const add = (at: number, condition: { column: string; op: Operator; value: unknown }) => {
    // A condition is said once in a filter: one that is already there is not said twice.
    if (groups.some((group) => group.conditions.some((one) => keyOf(one) === keyOf(condition))))
      return
    const next = groups.length
      ? groups.map((group, index) =>
          index === at ? { ...group, conditions: [...group.conditions, condition] } : group
        )
      : [{ any: false, conditions: [condition] }]
    props.onChange({ groups: next })
    props.onClose?.()
  }
  const take = (at: number, condition: { column: string; op: Operator; value: unknown }) =>
    props.onChange({
      groups: groups.map((group, index) =>
        index === at
          ? {
              ...group,
              conditions: group.conditions.filter((one) => keyOf(one) !== keyOf(condition)),
            }
          : group
      ),
    })
  const mode = (at: number, any: boolean) =>
    props.onChange({
      groups: groups.map((group, index) => (index === at ? { ...group, any } : group)),
    })
  return (
    <>
      {list.map((group, at) => (
        <Form key={group.conditions.map((one) => keyOf(one)).join(';') || `group-${at}`}>
          <Select
            label="Match"
            value={group.any ? 'any' : 'all'}
            choices={[
              ['all', 'All of them'],
              ['any', 'Any of them'],
            ]}
            onChange={(said) => mode(at, said === 'any')}
          />
          {group.conditions.map((condition) => (
            <Pill
              key={keyOf(condition)}
              title={`${condition.column} ${words[condition.op] ?? condition.op} ${String(condition.value ?? '')}`}
              onRemove={() => take(at, condition)}
            >
              {condition.column} {words[condition.op] ?? condition.op}{' '}
              {String(condition.value ?? '')}
            </Pill>
          ))}
          <Written
            columns={props.columns}
            start={at === 0 ? props.start : undefined}
            onAdd={(condition) => add(at, condition)}
          />
        </Form>
      ))}
      <Button
        onClick={() => props.onChange({ groups: [...groups, { any: false, conditions: [] }] })}
      >
        Add a group
      </Button>
    </>
  )
}

import { useEffect, useState } from 'react'
import type { Filter, Operator } from '@platform/core'
import type { Column } from '../columns/types.ts'
import { Button, Input, Select } from '../kit/controls.tsx'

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

/**
 * The conditions of a filter: the one the reader is adding. A condition is a column, an
 * operator, and a value — the operators are the column's own.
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
  const [column, setColumn] = useState(props.start ?? props.columns[0]?.name ?? '')
  const [op, setOp] = useState<string>('eq')
  const [value, setValue] = useState('')
  // The reader named a column: the filter opens on it.
  useEffect(() => {
    if (!props.start) return
    setColumn(props.start)
    setOp(props.columns.find((one) => one.name === props.start)?.type.operators[0] ?? 'eq')
  }, [props.start, props.columns])
  const held = props.columns.find((one) => one.name === column)
  const operators = (held?.type.operators ?? ['eq']).filter(
    (one) => !['in', 'not_in', 'has_any', 'has_none', 'has_all'].includes(one)
  )
  const add = () => {
    if (!column) return
    const many = op === 'in' || op === 'not_in'
    props.onChange({
      ...props.filter,
      [column]: {
        op: op as Operator,
        value: many ? value.split(',').map((one) => one.trim()) : value,
      },
    })
    setValue('')
    props.onClose?.()
  }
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
      <Button onClick={add}>Add the condition</Button>
    </>
  )
}

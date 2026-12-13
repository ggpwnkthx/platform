import { Group, Pill } from '@mantine/core'
import type { Filter } from '@platform/core'
import type { Field } from '../records.ts'
import { conditionWords, sortWords, useValueNames } from './said.ts'

/**
 * What the list in view is held to, said in words and taken off with a click: each condition
 * of the filter, the words searched for, and the order the rows are in. It is the same
 * filter, the same search and the same sort the controls above make — and, for a list whose
 * state is in its address, what a reader of the address could otherwise not see.
 */
export function Chips(props: {
  filter: Filter
  fields: Field[]
  onFilter: (filter: Filter) => void
  search: string
  onSearch: (search: string) => void
  sort?: string[]
  /** The columns the rows may be sorted by, where the list is sorted by its reader. */
  columns?: Field[]
  onSort?: (sort: string[]) => void
}) {
  const names = useValueNames(props.fields, props.filter)
  const conditions = props.filter.groups.flatMap((group, at) =>
    group.conditions.map((condition, n) => ({ at, n, condition }))
  )
  const sorted =
    props.sort?.length && props.onSort ? sortWords(props.sort, props.columns ?? []) : ''
  if (!conditions.length && !props.search && !sorted) return null
  const without = (at: number, n: number) => ({
    groups: props.filter.groups
      .map((group, i) =>
        i === at ? { ...group, conditions: group.conditions.filter((_, j) => j !== n) } : group
      )
      .filter((group) => group.conditions.length),
  })
  return (
    <Group gap="xs" wrap="wrap">
      {conditions.map(({ at, n, condition }) => (
        <Pill
          key={`${at}:${n}:${conditionWords(condition, props.fields, names)}`}
          withRemoveButton
          removeButtonProps={{ 'aria-label': 'Take this condition off' }}
          onRemove={() => props.onFilter(without(at, n))}
        >
          {conditionWords(condition, props.fields, names)}
        </Pill>
      ))}
      {props.search && (
        <Pill
          withRemoveButton
          removeButtonProps={{ 'aria-label': 'Take the search off' }}
          onRemove={() => props.onSearch('')}
        >
          Search “{props.search}”
        </Pill>
      )}
      {sorted && (
        <Pill
          withRemoveButton
          removeButtonProps={{ 'aria-label': 'Take the sort off' }}
          onRemove={() => props.onSort?.([])}
        >
          Sorted by {sorted}
        </Pill>
      )}
    </Group>
  )
}

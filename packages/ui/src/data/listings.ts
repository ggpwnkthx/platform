import type { Filter } from '@platform/core'
import { useGroups } from './groups.ts'
import { useStacks } from './stacks.ts'

/**
 * The groups of a table by a column, and the rows of each stack of them: the groups are
 * counted by PostgreSQL, and a stack reads its own page of its own group.
 */
export function useListings(query: {
  schema: string
  table: string
  /** The column the rows are grouped by, if they are. */
  column: string | null
  filter?: Filter
  search?: string
  sort?: string[]
}) {
  const groups = useGroups({
    schema: query.schema,
    table: query.table,
    column: query.column,
    filter: query.filter,
    search: query.search,
  })
  const stacks = useStacks({
    schema: query.schema,
    table: query.table,
    column: query.column,
    groups: groups.data ?? [],
    filter: query.filter,
    search: query.search,
    sort: query.sort,
  })
  return { groups, stacks }
}

import type { Filter } from '@platform/core'
import { useListings } from './listings.ts'
import { useRows } from './rows.ts'

/**
 * What the list reads: the rows of the table, in windows, the groups they are gathered
 * into, and the stacks of the groups. A group that is open reads its own windows.
 */
export function useListReads(props: {
  schema: string
  table: string
  filter: Filter
  search: string
  sort: string[]
  /** How many rows a window holds. */
  perPage: number
  /** Whether the rows are gathered into groups. */
  grouped: boolean
  /** The group that is open: it reads its own windows. */
  open?: { key: string } | null
  /** The column the rows are grouped by. */
  groupBy: string | null
}) {
  const { schema, table, filter, search, sort, perPage, grouped, open, groupBy } = props
  const rows = useRows({
    schema,
    table,
    filter,
    search,
    sort,
    perPage,
    group: grouped && open ? { column: groupBy!, key: open.key } : undefined,
    enabled: !grouped || !!open,
  })
  // The groups of the table, and the rows of each stack of them.
  const { groups, stacks } = useListings({
    schema,
    table,
    column: groupBy,
    filter,
    search,
    sort,
  })
  return { rows, groups, stacks }
}

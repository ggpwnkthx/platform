import type { Filter } from '@platform/core'
import { useListings } from './listings.ts'
import { useRows } from './rows.ts'

/**
 * What the list reads: the rows of the page, the groups they are gathered into, and the
 * stacks of the groups. A group that is open reads its own pages, and the table's own
 * page is its own.
 */
export function useListReads(props: {
  schema: string
  table: string
  filter: Filter
  search: string
  sort: string[]
  page: number
  perPage: number
  /** Whether the rows are gathered into groups. */
  grouped: boolean
  /** The group that is open: it reads its own pages. */
  open?: { key: string; page?: number } | null
  /** The column the rows are grouped by. */
  groupBy: string | null
}) {
  const { schema, table, filter, search, sort, page, perPage, grouped, open, groupBy } = props
  const rows = useRows({
    schema,
    table,
    filter,
    search,
    sort,
    page: grouped && open ? (open.page ?? 1) : page,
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

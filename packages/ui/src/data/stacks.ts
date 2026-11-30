import { type Filter, selectRows } from '@platform/core'
import { useQuery } from '@tanstack/react-query'
import { reachesOf } from '../columns/resolve.ts'
import { readable, useColumns } from './rows.ts'
import { session } from '../session/session.ts'

/**
 * The rows of each group, as a kanban's stacks hold them: every stack reads its own page
 * of its own group, under the reader's rights and the reader's filter, so the cards of a
 * stack are the rows of that group and not the rows of the table that happen to be on the
 * page.
 */
export function useStacks(query: {
  schema: string
  table: string
  /** The column the rows are grouped by. */
  column: string | null
  /** The groups, as PostgreSQL counted them. */
  groups: { key: string; count: number }[]
  filter?: Filter
  /** What the reader is looking for, across the columns they may read. */
  search?: string
  sort?: string[]
  perPage?: number
}) {
  const { db, catalog } = session.get()!
  const columns = useColumns(`${query.schema}.${query.table}`)
  return useQuery({
    queryKey: [
      'stacks',
      session.age(),
      query.schema,
      query.table,
      query.column,
      query.groups.map((one) => one.key),
      query.filter,
      query.search,
      query.sort,
    ],
    enabled: !!columns.data && !!query.column && query.groups.length > 0,
    queryFn: async () => {
      const held = columns.data ?? []
      const out: Record<string, Record<string, unknown>[]> = {}
      await Promise.all(
        query.groups.map(async (group) => {
          const found = await selectRows(db, {
            schema: query.schema,
            table: query.table,
            columns: readable(held),
            filter: query.filter ?? { groups: [] },
            search: query.search ?? '',
            reaches: reachesOf(catalog, held),
            group: { column: query.column!, key: group.key },
            sort: query.sort ?? [],
            limit: query.perPage ?? 25,
          })
          out[group.key] = found.rows
        })
      )
      return out
    },
  })
}

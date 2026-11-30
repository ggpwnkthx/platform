import { type Filter, readGroups } from '@platform/core'
import { useQuery } from '@tanstack/react-query'
import { reachesOf } from '../columns/resolve.ts'
import { session } from '../session/session.ts'
import { readable, useColumns } from './rows.ts'

/**
 * The groups of a table by one of its columns, counted by PostgreSQL under the reader's own
 * rights and the reader's own filter: a group the reader may not read is not counted at
 * all. The count of a group is of the whole group, and never of a page of it.
 */
export function useGroups(query: {
  schema: string
  table: string
  /** The column the rows are grouped by, if they are. */
  column: string | null
  filter?: Filter
  /** What the reader is looking for, across the columns they may read. */
  search?: string
}) {
  const { db, catalog } = session.get()!
  const columns = useColumns(`${query.schema}.${query.table}`)
  return useQuery({
    queryKey: [
      'groups',
      session.age(),
      query.schema,
      query.table,
      query.column,
      query.filter,
      query.search,
    ],
    enabled: !!columns.data && !!query.column,
    queryFn: async () => {
      const held = columns.data ?? []
      return await readGroups(db, {
        schema: query.schema,
        table: query.table,
        column: query.column!,
        filter: query.filter ?? { groups: [] },
        search: query.search ?? '',
        searchable: readable(held),
        reaches: reachesOf(catalog, held),
      })
    },
  })
}

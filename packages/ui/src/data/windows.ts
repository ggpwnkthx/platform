import { type Filter, selectRows } from '@platform/core'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { columnsOfTable, reachesOf } from '../columns/resolve.ts'
import type { Column } from '../columns/types.ts'
import { session } from '../session/session.ts'

/**
 * The rows of a table, as the address asks for them. Each is ordinary SQL run as the
 * reader: PostgreSQL decides what is read, and the rows are read in windows as the reader
 * scrolls towards the end of them.
 */
export interface RowsQuery {
  schema: string
  table: string
  filter?: Filter
  /** What the reader is looking for, across the columns they may read. */
  search?: string
  sort?: string[]
  /** How many rows a window holds: the rows are read a window at a time. */
  perPage: number
  /** The group whose rows are read: the column, and the key of the group. */
  group?: { column: string; key: string }
  /** Whether the rows are read at all: a closed group is read by no query. */
  enabled?: boolean
}

/** The columns of a table, as the catalog and their own metadata describe them. */
export function useColumns(resource: string) {
  const { db, catalog, presentations } = session.get()!
  return useQuery({
    queryKey: ['columns', session.age(), resource],
    queryFn: () => columnsOfTable(db, catalog, presentations, resource),
  })
}

/** The columns of the table, as the reader may read them. */
export const readable = (columns: Column[]) =>
  columns.filter((one) => one.column?.can_select).map((one) => one.name)

/**
 * The rows of a table, and the count of them under the same predicate. They are read in
 * windows: the first window, and then another as the reader scrolls towards the end of
 * what is read.
 */
export function useRows(query: RowsQuery) {
  const { db, catalog } = session.get()!
  const columns = useColumns(`${query.schema}.${query.table}`)
  const windows = useInfiniteQuery({
    queryKey: [
      'rows',
      session.age(),
      query.schema,
      query.table,
      query.filter,
      query.search,
      query.sort,
      query.group,
    ],
    // The rows are read with the columns the catalog holds: a list read before them would
    // be read with none.
    enabled: query.enabled !== false && !!columns.data,
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const held = columns.data ?? []
      const found = await selectRows(db, {
        schema: query.schema,
        table: query.table,
        columns: readable(held),
        searchable: readable(held),
        filter: query.filter ?? { groups: [] },
        search: query.search ?? '',
        reaches: reachesOf(catalog, held),
        group: query.group,
        sort: query.sort ?? [],
        limit: query.perPage,
        offset: pageParam,
      })
      return { rows: found.rows, total: found.total }
    },
    // Another window is read while there are rows left to read.
    getNextPageParam: (last, pages) =>
      last.rows.length && pages.length * query.perPage < last.total
        ? pages.length * query.perPage
        : undefined,
  })
  return {
    ...windows,
    /** The rows read so far: the windows of them, one after another. */
    data: windows.data
      ? {
          rows: windows.data.pages.flatMap((one) => one.rows),
          total: windows.data.pages[0]?.total ?? 0,
        }
      : undefined,
  }
}

import { countRows, type Filter, namesOf, readGroups, selectRows, sqlState } from '@platform/core'
import { type InfiniteData, useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { useAge } from '../app/read.ts'
import { type Signed, useSession } from '../session/session.ts'
import { readable, reads, type Row, searchable, type Table } from './table.ts'

export interface Asked {
  filter: Filter
  search: string
  sort: string[]
  group?: { column: string; key: string }
}
const PAGE = 100
/** How far the rows of a list are counted: past it the list says "more than", and counts no further. */
const COUNTED = 10_000

/**
 * The read of a list: the readable columns, under the filter, the search and the sort — or
 * the columns named, where what is read is what a reader chose to see of the rows.
 */
export const rowQuery = (t: Table, asked: Asked, columns?: string[]) => ({
  schema: t.schema,
  table: t.table,
  columns: columns ?? readable(t).map((c) => c.name),
  read: reads(t),
  searchable: searchable(t),
  filter: asked.filter,
  reaches: t.reaches,
  further: t.further,
  search: asked.search,
  sort: asked.sort,
  group: asked.group,
  limit: PAGE,
})

/** The names of the rows a page's keys point at, by column and id. */
export async function namesFor(signed: Signed, t: Table, rows: Row[]) {
  const out: Record<string, string> = {}
  for (const c of readable(t).filter((one) => one.relation)) {
    const ids = [
      ...new Set(
        rows
          .map((r) => r[c.name])
          .filter(Boolean)
          .map(String)
      ),
    ]
    if (!ids.length) continue
    const r = c.relation!
    for (const n of await namesOf(
      signed.db,
      signed.catalog,
      r.target_schema,
      r.target_table,
      ids,
      r.target_column
    ))
      out[`${c.name}:${n.id}`] = n.label
  }
  return out
}

/** A window of the rows of a list, as it is read. */
interface Page {
  rows: unknown[]
  names: Record<string, string>
  offset: number
  /** Whether the window came back full, and so may have rows after it. */
  full: boolean
}

/**
 * What a list shows while another reading of the same table is on its way: the rows it
 * shows already. A filter, a search or a sort that changes does not empty the list under the
 * reader's eyes, and a column's menu stays open while its values are ticked; a list of
 * another table waits for its own rows.
 */
const kept =
  <Data>(same: (key: readonly unknown[]) => boolean) =>
  (
    previous: Data | undefined,
    query: { queryKey: readonly unknown[] } | undefined
  ): Data | undefined =>
    query?.queryKey && same(query.queryKey) ? previous : undefined
const sameTable = (t: Table) => (key: readonly unknown[]) =>
  key[2] === t.schema && key[3] === t.table

/**
 * The rows of a list, read in windows as the reader scrolls towards the end of them, and as
 * far as `held` rows: a list holds that many and no more, however many the table has.
 */
export function useRows(t: Table, asked: Asked, rowsHeld: number) {
  const signed = useSession()
  const age = useAge()
  return useInfiniteQuery({
    queryKey: [age, 'rows', t.schema, t.table, asked, rowsHeld],
    placeholderData: kept<InfiniteData<Page, number>>(sameTable(t)),
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const limit = Math.min(PAGE, rowsHeld - pageParam)
      // The rows are counted apart (`useCount`): a window is read without waiting for it.
      const page = await selectRows(signed.db, {
        ...rowQuery(t, asked),
        limit,
        offset: pageParam,
        count: false,
      })
      return {
        rows: page.rows,
        names: await namesFor(signed, t, page.rows as Row[]),
        offset: pageParam,
        // A window that came back full may have rows after it.
        full: page.rows.length === limit,
      }
    },
    getNextPageParam: (last) =>
      last.full && last.offset + last.rows.length < rowsHeld
        ? last.offset + last.rows.length
        : undefined,
  })
}

/**
 * How many rows the list has, counted as far as ten thousand. The count is a read of its
 * own, so the rows are drawn without it; where PostgreSQL stops it for the time it takes,
 * the list says how many it has read and leaves the rest uncounted.
 */
export function useCount(t: Table, asked: Asked) {
  const signed = useSession()
  const age = useAge()
  return useQuery({
    queryKey: [age, 'count', t.schema, t.table, asked],
    placeholderData: kept<{ total: number; more: boolean } | null>(sameTable(t)),
    queryFn: async () => {
      try {
        return await countRows(signed.db, rowQuery(t, asked), COUNTED)
      } catch (error) {
        if (sqlState(error) === '57014') return null
        throw error
      }
    },
  })
}

export const groupsOf = (signed: Signed, t: Table, column: string, asked: Asked) =>
  readGroups(signed.db, {
    schema: t.schema,
    table: t.table,
    column,
    filter: asked.filter,
    search: asked.search,
    searchable: searchable(t),
    reaches: t.reaches,
    further: t.further,
  })

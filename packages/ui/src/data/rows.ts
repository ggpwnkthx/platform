import { type Filter, namesOf, readGroups, selectRows } from '@platform/core'
import { useInfiniteQuery } from '@tanstack/react-query'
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

/** The read of a list: the readable columns, under the filter, the search and the sort. */
export const rowQuery = (t: Table, asked: Asked) => ({
  schema: t.schema,
  table: t.table,
  columns: readable(t).map((c) => c.name),
  read: reads(t),
  searchable: searchable(t),
  filter: asked.filter,
  reaches: t.reaches,
  search: asked.search,
  sort: asked.sort,
  group: asked.group,
  limit: PAGE,
})

/** The names of the rows a page's keys point at, by column and id. */
async function namesFor(signed: Signed, t: Table, rows: Row[]) {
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

/** The rows of a list, read in windows as the reader scrolls towards the end of them. */
export function useRows(t: Table, asked: Asked) {
  const signed = useSession()
  const age = useAge()
  return useInfiniteQuery({
    queryKey: [age, 'rows', t.schema, t.table, asked],
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const page = await selectRows(signed.db, { ...rowQuery(t, asked), offset: pageParam })
      return { ...page, names: await namesFor(signed, t, page.rows as Row[]), offset: pageParam }
    },
    getNextPageParam: (last) => (last.offset + PAGE < last.total ? last.offset + PAGE : undefined),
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
  })

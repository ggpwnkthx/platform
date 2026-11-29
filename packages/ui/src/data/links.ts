import { linkedRows, linkedRowsOf } from '@platform/core'
import { useQuery } from '@tanstack/react-query'
import type { Column } from '../columns/types.ts'
import { session } from '../session/session.ts'

/**
 * The links of a row, as the reader may read them: the ids of the rows it is linked to,
 * under the name of the column that holds them.
 */
export function useRowLinks(schema: string, table: string, id: string, columns: Column[]) {
  const { db, catalog } = session.get()!
  const paths = columns
    .filter((one) => one.link?.kind === 'links')
    .map((one) => ({ column: one.name, path: one.link!.path }))
  return useQuery({
    queryKey: ['rowlinks', session.age(), schema, table, id, paths.map((one) => one.column)],
    enabled: !!id && paths.length > 0,
    queryFn: async () => {
      const held: Record<string, string[]> = {}
      for (const one of paths) {
        const rows = await linkedRows(db, catalog, one.path, id)
        held[one.column] = rows.map((row) => row.id)
      }
      return held
    },
  })
}

/**
 * The rows of a page, with the names of the rows they are linked to: the grid says who a
 * row is linked to, as it did before the remake. One read for the page, not one for each
 * row of it.
 */
export function useLinkedRows(query: {
  schema: string
  table: string
  /** The columns of the table, as the catalog holds them. */
  columns: Column[]
  rows: Record<string, unknown>[]
}) {
  const { db, catalog } = session.get()!
  const column = query.columns.find((one) => one.link?.kind === 'links')
  const path = column?.link?.path
  const ids = query.rows.map((row) => String(row.id ?? '')).filter(Boolean)
  const found = useQuery({
    queryKey: ['page-links', session.age(), query.schema, query.table, path?.table, ids],
    enabled: !!path && ids.length > 0,
    queryFn: async () => await linkedRowsOf(db, catalog, path!, ids),
  })
  const name = column?.name
  if (!name) return query.rows
  return query.rows.map((row) => {
    const linked = found.data?.[String(row.id ?? '')] ?? []
    return { ...row, [name]: linked.map((one) => one.label).join(', ') }
  })
}

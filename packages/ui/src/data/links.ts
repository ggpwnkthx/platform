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
 * row of it. The ids of the links are kept beside them: the difference from what the
 * reader saw is what a change of a link is.
 */
export function useLinkedRows(query: {
  schema: string
  table: string
  /** The columns of the table, as the catalog holds them. */
  columns: Column[]
  rows: Record<string, unknown>[]
}) {
  const { db, catalog } = session.get()!
  const links = query.columns.filter((one) => one.link?.kind === 'links')
  const ids = query.rows.map((row) => String(row.id ?? '')).filter(Boolean)
  const found = useQuery({
    queryKey: ['page-links', session.age(), query.schema, query.table, ids],
    enabled: !!links.length && ids.length > 0,
    queryFn: async () => {
      const held: Record<string, Record<string, { id: string; label: string }[]>> = {}
      for (const column of links) {
        const path = column.link!.path
        held[column.name] = await linkedRowsOf(db, catalog, path, ids)
      }
      return held
    },
  })
  const current: Record<string, Record<string, string[]>> = {}
  for (const [rowId, forColumn] of Object.entries(found.data ?? {})) {
    for (const [column, rows] of Object.entries(forColumn))
      current[rowId] = { ...current[rowId], [column]: rows.map((one) => one.id) }
  }
  const names = new Map(links.map((one) => [one.name, one.name]))
  if (!links.length) return { rows: query.rows, current }
  const rows = query.rows.map((row) => {
    const id = String(row.id ?? '')
    const linked = links.map((column) => ({
      name: column.name,
      labels: (found.data?.[column.name]?.[id] ?? []).map((one) => one.label),
    }))
    return {
      ...row,
      // The ids of the links, beside the names: the cell chooses the rows it is linked to.
      __links: Object.fromEntries(
        linked.map((one) => [one.name, (found.data?.[one.name]?.[id] ?? []).map((each) => each.id)])
      ),
      ...Object.fromEntries(
        linked.map((one) => [one.name, one.labels.join(', ') || names.get(one.name)])
      ),
    }
  })
  return { rows, current }
}

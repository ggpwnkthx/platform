import { linkedRows } from '@platform/core'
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

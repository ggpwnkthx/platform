import { pointingRows } from '@platform/core'
import { useQuery } from '@tanstack/react-query'
import { session } from '../session/session.ts'

/**
 * The rows that point at a row: the children of every relation that points at it, as the
 * reader may read them. A row the reader may not read is not said to be there.
 */
export function usePointingRows(schema: string, table: string, id: string) {
  const { db, catalog } = session.get()!
  return useQuery({
    queryKey: ['pointing', session.age(), schema, table, id],
    enabled: !!id,
    queryFn: () => pointingRows(db, catalog, schema, table, id),
  })
}

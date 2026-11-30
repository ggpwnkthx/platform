import { type ActivityInfo, activity } from '@platform/core'
import { useQuery } from '@tanstack/react-query'
import { session } from '../session/session.ts'

/**
 * The revisions the reader may read, newest first: every INSERT, UPDATE and DELETE is
 * logged, from any client, and a schema's owners read its history, cut to the columns
 * they may select.
 */
export function useActivity(schema: string, table?: string, row?: string, limit = 200) {
  const { db } = session.get()!
  return useQuery({
    queryKey: ['activity', session.age(), schema, table ?? null, row ?? null, limit],
    enabled: !!schema,
    queryFn: async () => await activity(db, { schema, table, row, limit }),
  })
}

/** The columns a revision changed: what it was, and what it became. */
export function changed(row: ActivityInfo): string[] {
  const before = row.before_row
  const after = row.after_row
  if (!before || !after) return []
  return Object.keys(after).filter(
    (key) =>
      !['updated_at', 'updated_by', 'version'].includes(key) &&
      JSON.stringify(before[key]) !== JSON.stringify(after[key])
  )
}

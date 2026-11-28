import { type LayoutRow } from '@platform/core'
import { useQuery } from '@tanstack/react-query'
import { session } from '../session/session.ts'

/**
 * The layouts of a table, as the reader may see them: their own, the ones shared with them,
 * and the ones the table's owner shared. PostgreSQL says which, by its own rules.
 */
export function useLayouts(resource: string) {
  const db = session.get()?.db
  return useQuery({
    queryKey: ['layouts', session.age(), resource],
    queryFn: async () => {
      if (!db) return [] as LayoutRow[]
      const found = await db.query<LayoutRow>(
        `SELECT id::text AS id, relation::text AS relation, name, kind, shared_with,
                is_default, definition, created_by, version::int AS version
           FROM platform.layouts
          WHERE relation = $1::regclass
          ORDER BY name`,
        [resource]
      )
      return found.rows
    },
    enabled: !!resource && !!db,
    // The pane keeps what it read while the read is made again.
    placeholderData: (was) => was,
  })
}

/** Who may see a layout, in words: a role, everyone, or the one it is theirs. */
export const scopeOf = (layout: LayoutRow) => {
  if (layout.shared_with === 'public') return "everyone's"
  if (layout.shared_with) return `shared with ${layout.shared_with}`
  return 'yours'
}

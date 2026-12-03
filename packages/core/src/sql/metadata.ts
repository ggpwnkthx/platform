import { InvalidName, list, lit, sql, stmt } from './kit.ts'

export type MetadataScope = 'schema' | 'table' | 'column'
export interface MetadataTarget {
  scope: MetadataScope
  schema: string
  table: string | null
  column: string | null
}

export const viewsKey = 'views'
export const renderersKey = 'renderers'
export const viewModes = ['show', 'hide', 'readonly'] as const
export type ViewMode = (typeof viewModes)[number]
export const defaultViews = { list: 'show', row: 'show', filter: 'show' } as const

/** The row that holds one saying of one item: its place, its key, and what was said. */
export const metadataColumns = 'scope, schema_name, table_name, column_name, key, value'

/** What is said of one item, by key: written, or written over what was said before. */
export const metadataStatements = (t: MetadataTarget, said: [key: string, value: unknown][]) =>
  stmt`INSERT INTO platform.item_metadata (${sql.raw(metadataColumns)})
VALUES ${list(
    said.map(
      ([key, value]) =>
        sql`(${lit(t.scope)}, ${lit(t.schema)}, ${lit(t.table)}, ${lit(t.column)}, ${lit(key)}, ${lit(JSON.stringify(value ?? null))}::jsonb)`
    ),
    ',\n       '
  )}
ON CONFLICT (scope, schema_name, coalesce(table_name, ''), coalesce(column_name, ''), key)
DO UPDATE SET value = EXCLUDED.value`
export const metadataStatement = (target: MetadataTarget, key: string, value: unknown) =>
  metadataStatements(target, [[key, value]])

export const metadataRemoval = (t: MetadataTarget, key: string) =>
  stmt`DELETE FROM platform.item_metadata
 WHERE scope = ${lit(t.scope)} AND schema_name = ${lit(t.schema)}
   AND table_name IS NOT DISTINCT FROM ${lit(t.table)}
   AND column_name IS NOT DISTINCT FROM ${lit(t.column)} AND key = ${lit(key)}`
/** Where a column appears: what the owner says, over the default of appearing everywhere. */
export function columnViewsStatement(target: MetadataTarget, views: Record<string, string>) {
  for (const [name, mode] of Object.entries(views))
    if (!viewModes.includes(mode as ViewMode))
      throw new InvalidName(`${name}: a view is shown, hidden or shown and locked`)
  return metadataStatement(target, viewsKey, { ...defaultViews, ...views })
}

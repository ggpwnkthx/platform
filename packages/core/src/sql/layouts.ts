/**
 * The statements that save, share and take away a layout. Nothing is autosaved: saving is
 * a shown INSERT, and changing one is a shown UPDATE of the parts that changed. The
 * definition is one of the listed values, and the row is written under the version the
 * reader saw.
 */
export interface LayoutDraft {
  /** The name the reader knows it by. */
  name: string
  /** The kind of layout it is: a grid, a gallery, a kanban, a form. */
  kind?: string
  /** Nobody (NULL), PUBLIC ('public', as pg_policies writes it) or a role, by name. */
  shared_with?: string | null
  /** What the layout arranges: its columns, its sort, its filter, its grouping. */
  definition?: unknown
}

/** The statement that saves a layout: one INSERT, with the values under it. */
export const layoutStatement = (relation: string, draft: LayoutDraft) => ({
  sql: `INSERT INTO platform.layouts (relation, name, kind, shared_with, definition)
        VALUES ($1::regclass, $2, $3, $4, $5::jsonb)`,
  parameters: [
    relation,
    draft.name,
    draft.kind ?? 'grid',
    draft.shared_with ?? null,
    JSON.stringify(draft.definition ?? {}),
  ],
})

/** The statement that changes a layout: the parts that changed, and the version it had. */
export const layoutChangeStatement = (
  id: string,
  draft: LayoutDraft,
  version: number | string
) => ({
  sql: `UPDATE platform.layouts
         SET name = $1, kind = $2, shared_with = $3, definition = $4::jsonb
       WHERE id = $5 AND version = $6`,
  parameters: [
    draft.name,
    draft.kind ?? 'grid',
    draft.shared_with ?? null,
    JSON.stringify(draft.definition ?? {}),
    id,
    version,
  ],
})

/** The statement that takes a layout away, under the version the reader saw. */
export const layoutRemoveStatement = (id: string, version: number | string) => ({
  sql: `DELETE FROM platform.layouts WHERE id = $1 AND version = $2`,
  parameters: [id, version],
})

/** The layouts of a table, as the reader may see them. */
export interface LayoutRow {
  id: string
  /** The table it is of, by name. */
  relation: string
  name: string
  kind: string
  shared_with: string | null
  is_default: boolean
  definition: unknown
  created_by: string
  version: number
}

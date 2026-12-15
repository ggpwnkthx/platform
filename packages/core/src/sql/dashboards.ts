import type { Db } from '../db.ts'

/**
 * The statements that save, share and take away a dashboard. Nothing is autosaved: saving is
 * a shown INSERT, and changing one is a shown UPDATE under the version the reader saw. The
 * definition is the widgets as they are, and PostgreSQL decides who may read them.
 */
export interface DashboardDraft {
  /** The name the reader knows it by. */
  name: string
  /** What it is for, in the maker's words. */
  notes?: string | null
  /** Nobody (NULL), PUBLIC ('public', as pg_policies writes it) or a role, by name. */
  shared_with?: string | null
  /** The widgets: what each is drawn from, and how it is drawn. */
  definition?: unknown
}

const parameters = (draft: DashboardDraft) => [
  draft.name,
  draft.notes ?? null,
  draft.shared_with ?? null,
  JSON.stringify(draft.definition ?? { widgets: [] }),
]

/** The statement that saves a dashboard: one INSERT, with the values under it. */
export const dashboardStatement = (draft: DashboardDraft) => ({
  sql: `INSERT INTO platform.dashboards (name, notes, shared_with, definition)
        VALUES ($1, $2, $3, $4::jsonb) RETURNING id`,
  parameters: parameters(draft),
})

/** The statement that changes a dashboard, under the version the reader saw. */
export const dashboardUpdateStatement = (
  id: string,
  version: number | string,
  draft: DashboardDraft
) => ({
  sql: `UPDATE platform.dashboards
        SET name = $1, notes = $2, shared_with = $3, definition = $4::jsonb
        WHERE id = $5 AND version = $6`,
  parameters: [...parameters(draft), id, version],
})

/** The statement that takes a dashboard away, under the version the reader saw. */
export const dashboardRemoveStatement = (id: string, version: number | string) => ({
  sql: `DELETE FROM platform.dashboards WHERE id = $1 AND version = $2`,
  parameters: [id, version],
})

/** A dashboard, as its maker and those it is shared with may see it. */
export interface DashboardRow {
  id: string
  name: string
  notes: string | null
  shared_with: string | null
  definition: unknown
  created_by: string
  version: number
}

/** A dashboard as a list of them is read: what it is called, and whose it is. */
export type DashboardEntry = Omit<DashboardRow, 'definition'>

const columns = 'id, name, notes, shared_with, created_by, version'

/**
 * The dashboards the caller may see, without what they hold: a list is read to be listed,
 * and the widgets of a dashboard are read when it is opened.
 */
export async function dashboardsOf(db: Db) {
  return (
    await db.query<DashboardEntry>(
      `SELECT ${columns} FROM platform.dashboards ORDER BY name, created_by`
    )
  ).rows
}

/** One dashboard, with its widgets; null where the caller may not see it, or it is gone. */
export async function dashboardOf(db: Db, id: string) {
  return (
    (
      await db.query<DashboardRow>(
        `SELECT ${columns}, definition FROM platform.dashboards WHERE id = $1`,
        [id]
      )
    ).rows[0] ?? null
  )
}

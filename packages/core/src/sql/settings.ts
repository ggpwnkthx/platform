import type { Db } from '../db.ts'

/**
 * A person's settings: what they have chosen for themself, by name. They are rows of
 * `platform.settings`, which PostgreSQL shows to the login that wrote them and to nobody
 * else, so the statements here name no person: the caller's are the only ones there are.
 *
 * They are written as they are chosen, without the review a change to the site's data is
 * given: a setting changes what its owner is shown, and nothing anybody else reads.
 */
export type Settings = Record<string, unknown>

/** The caller's settings. */
export async function settingsOf(db: Db): Promise<Settings> {
  const { rows } = await db.query<{ name: string; value: unknown }>(
    `SELECT name, value FROM platform.settings WHERE role = session_user`
  )
  return Object.fromEntries(rows.map((row) => [row.name, row.value]))
}

/** The statement that keeps a setting: written the first time, and written over after. */
export const settingStatement = (name: string, value: unknown) => ({
  sql: `INSERT INTO platform.settings (name, value) VALUES ($1, $2::jsonb)
        ON CONFLICT (role, name) DO UPDATE SET value = EXCLUDED.value`,
  parameters: [name, JSON.stringify(value)],
})

/** The statement that forgets a setting: what the interface does by itself is what is left. */
export const settingRemoveStatement = (name: string) => ({
  sql: `DELETE FROM platform.settings WHERE role = session_user AND name = $1`,
  parameters: [name],
})

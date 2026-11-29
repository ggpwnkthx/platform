import type { Db } from '../db.ts'
import type { Catalog } from '../catalog/types.ts'
import { labelColumn } from '../catalog/labels.ts'
import { k } from './k.ts'
import { asText, run } from './query.ts'
import type { RelationPath } from './query.ts'
/**
 * The rows that a page's rows are linked to, and the names they are known by: one read
 * for the page, not one for each row of it.
 */
export async function linkedRowsOf(
  db: Db,
  catalog: Catalog,
  path: RelationPath,
  ids: readonly string[]
): Promise<Record<string, { id: string; label: string }[]>> {
  const out: Record<string, { id: string; label: string }[]> = {}
  if (!ids.length) return out
  const links = await run<{ base: string; id: string }>(
    db,
    k
      .withSchema(path.schema)
      .selectFrom(path.table)
      .select([asText(path.fk).as('base'), asText(path.target).as('id')])
      .where(path.fk, 'in', ids as string[])
  )
  const wanted = links.rows.map((row) => String(row.id))
  if (!wanted.length) return out
  const key = path.target_column ?? 'id'
  const label = labelColumn(catalog, path.target_schema, path.target_table)
  const found = await run<{ id: string; label: string }>(
    db,
    k
      .withSchema(path.target_schema)
      .selectFrom(path.target_table)
      .select([asText(key).as('id'), (label ? asText(label) : asText(key)).as('label')])
      .where(asText(key), 'in', wanted)
  ).catch(() => null) // a row policy or a column grant may refuse: the ids are shown instead
  const names = new Map((found?.rows ?? []).map((row) => [String(row.id), String(row.label)]))
  for (const row of links.rows) {
    const base = String(row.base)
    if (!out[base]) out[base] = []
    const list = out[base]
    const id = String(row.id)
    if (!list.some((one) => one.id === id)) list.push({ id, label: names.get(id) ?? id })
  }
  return out
}

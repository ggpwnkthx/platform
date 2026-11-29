import type { RelationPath } from './query.ts'
import { ident, InvalidName } from '../sql/kit.ts'

/**
 * The statements that write the links of a row, and the values they hold: the rows to add,
 * and the rows to take away. The difference from what the reader saw is what is shown,
 * and what is shown is what runs.
 */
export function linkStatements(
  path: RelationPath,
  id: string,
  added: string[],
  removed: string[]
): { sql: string; parameters: readonly unknown[] }[] {
  const out: { sql: string; parameters: readonly unknown[] }[] = []
  for (const value of added) {
    out.push({
      sql: `INSERT INTO ${ident(path.schema, path.table)} (${ident(path.fk)}, ${ident(path.target)})
            VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      parameters: [id, value],
    })
  }
  for (const value of removed) {
    out.push({
      sql: `DELETE FROM ${ident(path.schema, path.table)}
            WHERE ${ident(path.fk)} = $1 AND ${ident(path.target)} = $2`,
      parameters: [id, value],
    })
  }
  return out
}

/**
 * A row made as it is linked: the new row's id never leaves the statement, and the link
 * to it is written in the same breath. One statement, so one transaction holds both, and
 * nothing is known of the new row until PostgreSQL says so.
 */
export function madeLinkStatement(draft: {
  /** The row that is made. */
  schema: string
  table: string
  values: Record<string, unknown>
  /** The join table's two keys, and the row that links it. */
  link: { schema: string; table: string; fk: string; target: string; id: string }
}): { sql: string; parameters: readonly unknown[] } {
  const columns = Object.keys(draft.values)
  if (!columns.length) throw new InvalidName('Say what the new row holds.')
  const places = columns.map((_, at) => `$${at + 1}`)
  const parameters = Object.values(draft.values)
  const made = `INSERT INTO ${ident(draft.schema, draft.table)} (${columns
    .map((name) => ident(name))
    .join(', ')}) VALUES (${places.join(', ')}) RETURNING "id"`
  const linked = `INSERT INTO ${ident(draft.link.schema, draft.link.table)} (${ident(
    draft.link.fk
  )}, ${ident(draft.link.target)}) SELECT $${parameters.length + 1}, "id" FROM made`
  return { sql: `WITH made AS (${made})\n${linked}`, parameters: [...parameters, draft.link.id] }
}

/**
 * A row made as it is pointed at: the new row's id never leaves the statement, and the
 * row that points at it is written in the same breath. One statement, so one transaction
 * holds both.
 */
export function madeRelationStatement(draft: {
  /** The row that is made. */
  schema: string
  table: string
  values: Record<string, unknown>
  /** The row that points at it: the column, the row, and the version the reader saw. */
  relation: { schema: string; table: string; column: string; id: string; version: number | string }
}): { sql: string; parameters: readonly unknown[] } {
  const columns = Object.keys(draft.values)
  if (!columns.length) throw new InvalidName('Say what the new row holds.')
  const places = columns.map((_, at) => `$${at + 1}`)
  const parameters = Object.values(draft.values)
  const made = `INSERT INTO ${ident(draft.schema, draft.table)} (${columns
    .map((name) => ident(name))
    .join(', ')}) VALUES (${places.join(', ')}) RETURNING "id"`
  const pointed = `UPDATE ${ident(draft.relation.schema, draft.relation.table)} SET ${ident(
    draft.relation.column
  )} = (SELECT "id" FROM made) WHERE "id" = $${parameters.length + 1} AND "version" = $${
    parameters.length + 2
  }`
  return {
    sql: `WITH made AS (${made})\n${pointed}`,
    parameters: [...parameters, draft.relation.id, draft.relation.version],
  }
}

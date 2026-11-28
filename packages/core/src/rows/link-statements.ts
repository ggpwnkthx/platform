import type { RelationPath } from './query.ts'
import { ident } from '../sql/kit.ts'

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

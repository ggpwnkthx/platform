import { sql } from 'kysely'
import { k } from './k.ts'
import type { RelationPath } from './query.ts'

/**
 * The statements that write the links of a row, and the values they hold: the rows to add,
 * and the rows to take away. The difference from what the reader saw is what is shown.
 */
export function linkStatements(
  path: RelationPath,
  id: string,
  added: string[],
  removed: string[]
): { sql: string; parameters: readonly unknown[] }[] {
  const out: { sql: string; parameters: readonly unknown[] }[] = []
  for (const value of added) {
    const compiled = sql`INSERT INTO ${sql.id(path.schema, path.table)} (${sql.id(
      path.fk
    )}, ${sql.id(path.target)}) VALUES (${sql.val(id)}, ${sql.val(
      value
    )}) ON CONFLICT DO NOTHING`.compile(k)
    out.push({ sql: compiled.sql, parameters: compiled.parameters })
  }
  for (const value of removed) {
    const compiled = sql`DELETE FROM ${sql.id(path.schema, path.table)} WHERE ${sql.id(
      path.fk
    )} = ${sql.val(id)} AND ${sql.id(path.target)} = ${sql.val(value)}`.compile(k)
    out.push({ sql: compiled.sql, parameters: compiled.parameters })
  }
  return out
}

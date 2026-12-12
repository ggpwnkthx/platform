import { type Db, type Result, type SqlStatement, transaction, unchanged } from '@platform/core'

export interface Statement extends SqlStatement {
  /** A write of one row that must change it: none changed is a refusal (the row is gone, or held by a policy). */
  changesARow?: boolean
  /** VACUUM and its kind cannot run inside a transaction: such a statement is sent alone. */
  alone?: boolean
}
export type Statements = readonly (string | Statement)[]

export const statementOf = (one: string | Statement): Statement =>
  typeof one === 'string' ? { sql: one } : one

/** Destructive statements are said so: their button is red. */
export const destructive = (statements: Statements) =>
  statements.some((one) =>
    /^\s*(DROP|DELETE|REVOKE|TRUNCATE|ALTER\s+\w+\s+.*\bDROP\b)/is.test(statementOf(one).sql)
  )

/** Which statement of a change PostgreSQL refused, where it refused one of several. */
export const refusedAt = (error: unknown): number | undefined =>
  typeof (error as { at?: unknown })?.at === 'number' ? (error as { at: number }).at : undefined

/**
 * Runs statements as one transaction, on the connection given, and answers with what each
 * answered: a row made at once is known by what its statement answered with. A statement
 * that is refused undoes the change, and says which of them it was.
 */
export async function runStatements(db: Db, statements: Statements): Promise<Result[]> {
  const all = statements.map(statementOf)
  if (all.length === 1 && all[0]!.alone) {
    return [await db.query(all[0]!.sql)]
  }
  const results: Result[] = []
  await transaction(db, async () => {
    for (const [at, one] of all.entries()) {
      try {
        const result = await db.query(one.sql, [...(one.parameters ?? [])])
        unchanged(result)
        if (one.changesARow && result.rowCount === 0)
          throw Object.assign(
            new Error(
              'No row was changed: it is gone, it was changed since it was read, or a policy holds it.'
            ),
            { code: 'P0002' }
          )
        results.push(result)
      } catch (error) {
        if (error && typeof error === 'object') throw Object.assign(error, { at })
        throw error
      }
    }
  })
  return results
}

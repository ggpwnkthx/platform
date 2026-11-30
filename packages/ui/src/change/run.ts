import { type Db, transaction, unchanged } from '@platform/core'

export interface Statement {
  sql: string
  parameters?: readonly unknown[]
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

/** Runs statements as one transaction, on the connection given. */
export async function runStatements(db: Db, statements: Statements) {
  const all = statements.map(statementOf)
  if (all.length === 1 && all[0]!.alone) {
    await db.query(all[0]!.sql)
    return
  }
  await transaction(db, async () => {
    for (const one of statements.map(statementOf)) {
      const result = await db.query(one.sql, [...(one.parameters ?? [])])
      unchanged(result)
      if (one.changesARow && result.rowCount === 0)
        throw Object.assign(
          new Error(
            'No row was changed: it is gone, it was changed since it was read, or a policy holds it.'
          ),
          { code: 'P0002' }
        )
    }
  })
}

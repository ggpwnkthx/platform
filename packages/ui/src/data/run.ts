import { type Db, transaction, unchanged } from '@platform/core'
import { session } from '../session/session.ts'

/** A statement to run: its text, the values it holds, and what it must change. */
export interface Statement {
  sql: string
  parameters: readonly unknown[]
  /**
   * How many rows the statement must change. A write that changes none is a refusal:
   * PostgreSQL held the row, or another writer changed it first.
   */
  expect?: number
}

/**
 * The statements a change runs, as the reader, in one transaction: what is shown is what
 * runs, and a refusal undoes the whole of it.
 */
export async function run(statements: readonly (string | Statement)[], atomic = true) {
  await session.get()!.db.exclusive(async (one: Db) => {
    const each = async () => {
      // A GRANT or REVOKE that PostgreSQL only warns changed nothing undoes the whole change.
      for (const [at, statement] of statements.entries())
        try {
          const text = typeof statement === 'string' ? statement : statement.sql
          const parameters = typeof statement === 'string' ? [] : statement.parameters
          const result = await one.query(text, [...parameters])
          unchanged(result)
          // A write that changes no row is a refusal: PostgreSQL held it, or another
          // writer changed the row first.
          const wanted = typeof statement === 'string' ? undefined : statement.expect
          if (wanted !== undefined && (result.rowCount ?? 0) !== wanted)
            throw new Error(`PostgreSQL changed no row: a policy refused it, or the row is gone.`)
        } catch (error) {
          throw Object.assign(error as object, { statement: at })
        }
    }
    await (atomic ? transaction(one, each) : each())
  })
  await session.refresh()
}

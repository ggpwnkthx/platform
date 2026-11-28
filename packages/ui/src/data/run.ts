import { type Db, transaction, unchanged } from '@platform/core'
import { session } from '../session/session.ts'

/** A statement to run: its text, and the values it holds. */
export interface Statement {
  sql: string
  parameters: readonly unknown[]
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
          unchanged(await one.query(text, [...parameters]))
        } catch (error) {
          throw Object.assign(error as object, { statement: at })
        }
    }
    await (atomic ? transaction(one, each) : each())
  })
  await session.refresh()
}

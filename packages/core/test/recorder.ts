import type { Db, Result } from '../src/db.ts'

/**
 * A database that answers nothing, and keeps the statements it was given: what the SQL the
 * platform writes is looked at with.
 */
export function recorder(): Db & { said: string[]; given: unknown[][] } {
  const said: string[] = []
  const given: unknown[][] = []
  const answer = async (text: string, params: unknown[] = []): Promise<Result> => {
    said.push(text)
    given.push(params)
    return { rows: [], fields: [], command: 'SELECT', rowCount: 0 }
  }
  return { said, given, query: answer } as unknown as Db & { said: string[]; given: unknown[][] }
}

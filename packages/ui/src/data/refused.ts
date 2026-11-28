import { describe, sqlState } from '@platform/core'

/** What PostgreSQL refused, as an error whose message is its own words and its SQLSTATE. */
export class Refused extends Error {
  code?: string
  detail?: string
  /** Which of the statements PostgreSQL refused, and where in it, when it said. */
  fault?: { statement: number; position?: number; named?: string }
  constructor(cause: unknown) {
    const said = describe(cause)
    super(said.title)
    this.code = sqlState(cause)
    this.detail = said.detail
    const { statement, position } = cause as { statement?: number; position?: string | number }
    if (typeof statement === 'number')
      this.fault = {
        statement,
        position: Number(position) || undefined,
        named: /"([^"]+)"/.exec(String((cause as Error).message))?.[1],
      }
  }
}

/** The statements a change runs, as PostgreSQL answered them. */
export const asked = async <T>(work: () => Promise<T>) => {
  try {
    return await work()
  } catch (error) {
    throw error instanceof Refused ? error : new Refused(error)
  }
}

import { type Result, splitStatements } from '@platform/core'
import { useMutation } from '@tanstack/react-query'
import { session } from '../session/session.ts'

/** What a statement answered: its rows, its fields, and what PostgreSQL said beside it. */
export interface Answer {
  fields: string[]
  rows: Record<string, unknown>[]
  command: string
  count: number
  notices: string[]
  /** How many statements were run: a script is cut at its semicolons and run one at a time. */
  statements: number
  /** The plan of the statement, when a plan was asked for. */
  plan?: string
}

/** What the reader asks of PostgreSQL: a statement, and how it is to be run. */
export interface Question {
  text: string
  /** The statement is a script: it is cut at its semicolons, and run one statement at a time. */
  script?: boolean
  /** The plan of the statement, rather than the statement itself. */
  explain?: 'plan' | 'analyze'
}

/**
 * The reader's own statement, run as the reader: PostgreSQL checks it as it checks every
 * other statement, and there is no sandbox. A script is cut at its semicolons and run one
 * statement at a time, so nothing rides along with another statement.
 */
export async function ask(question: Question): Promise<Answer> {
  const statements = question.script ? splitStatements(question.text) : [question.text.trim()]
  if (!statements.length) throw new Error('Write a statement to run.')
  if (question.explain && statements.length !== 1)
    throw new Error('A plan is of one statement: run the script as statements.')
  const asked = question.explain
    ? [
        `EXPLAIN (${question.explain === 'analyze' ? 'ANALYZE, BUFFERS, ' : ''}FORMAT TEXT) ${statements[0]}`,
      ]
    : statements
  return await session.get()!.db.own(
    async (one) => {
      const notices: string[] = []
      let result: Result | null = null
      for (const [at, statement] of asked.entries())
        try {
          result = await one.query(statement)
          notices.push(...(result.notices ?? []).map((one) => one.message ?? ''))
        } catch (error) {
          throw Object.assign(error as object, { statement: at })
        }
      return {
        fields: result!.fields.map((field) => field.name),
        rows: result!.rows,
        command: result!.command,
        count: result!.rowCount ?? 0,
        notices,
        statements: asked.length,
        plan: question.explain
          ? result!.rows.map((row) => String(Object.values(row)[0])).join('\n')
          : undefined,
      }
    },
    { atomic: asked.length > 1, undo: question.explain === 'analyze' }
  )
}

/** The statement the reader asks, and the answer PostgreSQL gives. */
export function useAsk() {
  return useMutation({ mutationFn: ask })
}

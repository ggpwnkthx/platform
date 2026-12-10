/**
 * What a page holds from one statement. The driver gives a statement's rows as they come off
 * the wire; the platform counts them there, and a statement that answers with more than the
 * bound is refused before the rest are read — the page is told at once, while the statement
 * is still answering, so that whoever holds the login may throw it away.
 */
import { describe, expect, test } from 'bun:test'
import { type Result, TooMany, transaction } from '../src/db.ts'
import { fromPg } from '../src/token-client.ts'

type Done = (error: Error | null, result: unknown) => void

/** The driver's Query, as far as the platform touches it: it keeps the rows it is given. */
class Query {
  rows: unknown[] = []
  constructor(readonly config: { text: string; values?: unknown[] }) {}
  requiresPreparation() {
    return false
  }
  handleDataRow(message: { length: number }) {
    this.rows.push(message)
  }
}

/** A driver's client that answers every statement with rows of a size, and may never finish. */
function client(answer: { rows: number; bytes: number; finishes?: boolean }) {
  const sent: Query[] = []
  class Client {
    static Query = Query
    query(query: Query, done: Done) {
      sent.push(query)
      for (let at = 0; at < answer.rows; at++) query.handleDataRow({ length: answer.bytes })
      if (answer.finishes !== false)
        done(null, { rows: query.rows, fields: [], command: 'SELECT', rowCount: query.rows.length })
    }
  }
  return { sent, db: fromPg(new Client(), { rows: 3, bytes: 100 }) }
}

describe('a statement’s answer is held to a bound', () => {
  test('an answer within it is given whole', async () => {
    const { db } = client({ rows: 3, bytes: 10 })
    expect((await db.query('SELECT 1')).rows).toHaveLength(3)
    const [script] = (await db.exec!('SELECT 1; SELECT 2')) as [Result]
    expect(script.rows).toHaveLength(3)
  })

  test('more rows than it are refused, and the rows past it are never kept', async () => {
    const { db, sent } = client({ rows: 50, bytes: 10 })
    const refused = await db.query('SELECT 1').catch((error) => error)
    expect(refused).toBeInstanceOf(TooMany)
    expect(refused.of).toBe('rows')
    expect(refused.message).toContain('more than 3 rows')
    expect(sent[0]!.rows).toHaveLength(3)
  })

  test('more bytes than it are refused, though the rows are few', async () => {
    const { db } = client({ rows: 2, bytes: 80 })
    const refused = await db.exec!('SELECT 1').catch((error) => error)
    expect(refused).toBeInstanceOf(TooMany)
    expect(refused.of).toBe('bytes')
  })

  test('the refusal does not wait for a statement that is still answering', async () => {
    const { db } = client({ rows: 50, bytes: 10, finishes: false })
    expect(await db.query('SELECT 1').catch((error) => error)).toBeInstanceOf(TooMany)
  })

  test('the refusal is not read as a lost session, which would be asked again', async () => {
    const { broken } = await import('../src/db.ts')
    expect(broken(new TooMany({ rows: 3, bytes: 100 }, 'rows'))).toBe(false)
  })

  test('a transaction it ends is not rolled back behind it: the login is thrown away', async () => {
    const said: string[] = []
    const db = {
      query: async (text: string) => {
        said.push(text)
        return { rows: [], fields: [], command: '', rowCount: 0 }
      },
    }
    const over = new TooMany({ rows: 3, bytes: 100 }, 'rows')
    await expect(transaction(db, () => Promise.reject(over))).rejects.toBe(over)
    expect(said).toEqual(['BEGIN'])
    await expect(transaction(db, () => Promise.reject(new Error('no')))).rejects.toThrow('no')
    expect(said).toEqual(['BEGIN', 'BEGIN', 'ROLLBACK'])
  })

  test('a transaction is undone when what it answered with says so', async () => {
    const said: string[] = []
    const db = {
      query: async (text: string) => {
        said.push(text)
        return { rows: [], fields: [], command: '', rowCount: 0 }
      },
    }
    await transaction(
      db,
      async () => 1,
      (result) => result > 1
    )
    await transaction(
      db,
      async () => 2,
      (result) => result > 1
    )
    expect(said).toEqual(['BEGIN', 'COMMIT', 'BEGIN', 'ROLLBACK'])
  })
})

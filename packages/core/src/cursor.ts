import type { Db, Notice, Result } from './db.ts'

/**
 * A long answer, read a part at a time. PostgreSQL holds the rows and the page asks for the
 * next of them, through a cursor: however many rows a statement answers with, the page holds
 * one batch. A cursor lives in a transaction, on one session, so everything here is run
 * inside one — `transaction`, or the reader's own login (`own`).
 */

/** The cursor's name: a session reads one long answer at a time. */
const cursor = 'platform_read'
const savepoint = 'platform_read_first'

/** How many rows are asked for at once. */
export const BATCH = 1000

/** The statement, as a cursor is opened on it: one statement, without its last semicolon. */
const one = (text: string) => text.trim().replace(/;\s*$/, '')

/**
 * The rows of a statement, a batch at a time, in the order PostgreSQL answers with them. The
 * statement is one that reads — a SELECT, a VALUES, a WITH that writes nothing — since those
 * are what a cursor is opened on: any other is refused by PostgreSQL as the cursor is declared.
 *
 * Each batch is a statement of its own, so the time a statement may take is the time one
 * batch may take, not the whole read.
 */
export async function* batches<Row = Record<string, unknown>>(
  db: Db,
  text: string,
  params: readonly unknown[] = [],
  size = BATCH
): AsyncGenerator<Result<Row>> {
  await declare(db, text, params)
  yield* fetched<Row>(db, size)
}

const declare = (db: Db, text: string, params: readonly unknown[] = []) =>
  db.query(`DECLARE ${cursor} NO SCROLL CURSOR FOR ${one(text)}`, [...params])

/** The rows of the cursor that is open, a batch at a time, and the cursor closed after them. */
async function* fetched<Row>(db: Db, size: number): AsyncGenerator<Result<Row>> {
  const asked = Math.max(1, Math.floor(size))
  try {
    for (;;) {
      const batch = await db.query<Row>(`FETCH ${asked} FROM ${cursor}`)
      yield batch
      if (batch.rows.length < asked) return
    }
  } finally {
    // A cursor left open is closed with its transaction: a refusal here changes nothing.
    await db.query(`CLOSE ${cursor}`).catch(() => undefined)
  }
}

/**
 * The reader's own SQL, answered with no more than `upTo` rows of each statement's answer.
 *
 * One statement that reads is read through a cursor, as far as `upTo` rows: an answer longer
 * than that is given as its first rows and marked `more`, and the rows past them are never
 * sent. Anything else — a statement that writes, or a script of several — is run as it is
 * written, where the bound of one statement (`most`) still holds.
 *
 * This runs inside a transaction. Whoever holds it undoes it when an answer is `more`: a
 * statement that was not read to its end was not run to its end either, and what the rows
 * it did answer with wrote is not to be kept as though it had been.
 */
export async function answers(db: Db, text: string, upTo: number): Promise<Result[]> {
  await db.query(`SAVEPOINT ${savepoint}`)
  try {
    await declare(db, text)
  } catch {
    // Not a statement a cursor reads, or not one statement: it is run as it is written,
    // and what is wrong with it, if anything is, is said of the reader's own text.
    await db.query(`ROLLBACK TO SAVEPOINT ${savepoint}`)
    return db.exec ? db.exec(text) : [await db.query(text)]
  }
  const rows: Record<string, unknown>[] = []
  const notices: Notice[] = []
  let fields: Result['fields'] = []
  for await (const batch of fetched<Record<string, unknown>>(db, Math.min(BATCH, upTo + 1))) {
    fields = batch.fields
    notices.push(...(batch.notices ?? []))
    for (const row of batch.rows) rows.push(row)
    if (rows.length > upTo) break
  }
  const more = rows.length > upTo
  if (more) rows.length = upTo
  return [{ rows, fields, command: 'SELECT', rowCount: rows.length, notices, more }]
}

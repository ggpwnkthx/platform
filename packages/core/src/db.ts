import { decodeJwt } from 'jose/jwt/decode'

/** Public package/database version. Keep aligned with package.json and the installation SQL. */
export const VERSION = '0.10.0'

/** What PostgreSQL said beside a statement that it ran: a WARNING, a NOTICE, an INFO. */
export interface Notice {
  severity?: string
  message?: string
  code?: string
}
export interface Result<Row = Record<string, unknown>> {
  rows: Row[]
  fields: { name: string; dataTypeID: number }[]
  command: string
  rowCount: number | null
  /** What PostgreSQL said while the statement ran. */
  notices?: Notice[]
  /** Whether rows were left unread: the answer holds the first of them, and there are more. */
  more?: boolean
}

/** The most one statement may answer with: the rows, and the bytes PostgreSQL sent for them. */
export interface Most {
  rows: number
  bytes: number
}
/**
 * What a page holds from one statement, at most. A read of a table asks for a window of it,
 * and a long answer is read through a cursor (`cursor.ts`), so nothing the platform asks comes
 * near this: it is what stands between a statement nobody bounded and the browser's memory.
 */
export const most: Most = { rows: 100_000, bytes: 64 * 1024 * 1024 }

/**
 * A statement that answered with more than the page holds from one. The rows past the bound
 * were dropped as they came, and the statement is still answering: the session it ran on is
 * to be thrown away, which is what stops it, and undoes what it wrote.
 */
export class TooMany extends Error {
  constructor(
    readonly most: Most,
    readonly of: keyof Most
  ) {
    const bound =
      of === 'rows'
        ? `${most.rows.toLocaleString('en-US')} rows`
        : `${Math.round(most.bytes / (1024 * 1024))} MB of rows`
    super(
      `The statement answered with more than ${bound}, which is more than this page holds from one statement. It was stopped, and nothing it wrote was kept. Ask for fewer rows — a LIMIT, or a narrower WHERE — or export the rows to a file.`
    )
    this.name = 'TooMany'
  }
}
/**
 * A GRANT or REVOKE that changed nothing — the caller holds no GRANT OPTION, or another role
 * made the grant — is only warned of (01007, 01006). The warning is PostgreSQL's answer that
 * the change was not made, so it is raised as the refusal it is.
 */
export function unchanged(result: Result): void {
  const warned = result.notices?.find((n) => /^0100[67]$/.test(n.code ?? ''))
  if (warned) throw Object.assign(new Error(warned.message), { code: warned.code })
}

/**
 * The one seam to PostgreSQL. `query` runs exactly one statement with bound parameters (the
 * extended protocol, so a second statement smuggled into the text is refused by the server).
 * `exec` runs a script the reader wrote themself (the simple protocol): PostgreSQL splits it
 * into its statements, runs them as one implicit transaction unless the script says
 * otherwise, and answers each. Drivers are adapted in `token-client.ts` and, for the dev mode
 * and tests alone, `../dev/pglite.ts`.
 */
export interface Db {
  query<Row = Record<string, unknown>>(text: string, params?: unknown[]): Promise<Result<Row>>
  exec?(script: string): Promise<Result[]>
}

/** The rows a statement answers with. */
export const read = async <Row>(db: Db, text: string, params?: unknown[]) =>
  (await db.query<Row>(text, params)).rows

/**
 * A transaction of the platform's own making. A statement that writes more than one row needs
 * one: without it, the read and the write that follow each other are two transactions, and
 * another writer may come between them.
 */
export async function transaction<T>(
  db: Db,
  work: () => Promise<T>,
  /** Whether the work is undone at its end: always, or as what it answered with says. */
  dryRun: boolean | ((result: T) => boolean) = false
): Promise<T> {
  await db.query('BEGIN')
  try {
    const result = await work()
    const undone = typeof dryRun === 'function' ? dryRun(result) : dryRun
    await db.query(undone ? 'ROLLBACK' : 'COMMIT')
    return result
  } catch (error) {
    // A statement that answered with too much is still answering: a ROLLBACK would wait
    // behind it. Its session is thrown away by whoever holds it, and that undoes the work.
    if (!(error instanceof TooMany)) await db.query('ROLLBACK').catch(() => undefined)
    throw error
  }
}

/** A script goes through `exec` where the driver has one; one statement is all it is otherwise. */
export const script = async (db: Db, text: string): Promise<Result[]> =>
  db.exec ? db.exec(text) : [await db.query(text)]

type PgError = Error & { code?: string; detail?: string; hint?: string }
export const sqlState = (error: unknown): string | undefined =>
  typeof (error as PgError)?.code === 'string' ? (error as PgError).code : undefined

/**
 * What is said of a statement PostgreSQL stopped for the time it took: the site lets a
 * statement run so long and no longer, and on a large table a read that sorts, searches or
 * counts by a column with no index is the one that runs out of it.
 */
const slow = (e: PgError, code: string) =>
  code === '57014' && /statement timeout/i.test(e.message)
    ? 'The statement ran for longer than this site lets one run, so PostgreSQL stopped it. On a large table, narrow the filter, or sort and search by columns that have an index.'
    : code === '25P03'
      ? 'The session waited inside a transaction for longer than this site lets one wait, so PostgreSQL ended it.'
      : undefined

/** An error as the interface and the CLI say it: PostgreSQL's message with its SQLSTATE. */
export function describe(error: unknown): { title: string; detail?: string } {
  const e = error as PgError
  const code = sqlState(error)
  if (code && /^[0-9A-Z]{5}$/.test(code)) {
    const detail = [e.detail, e.hint && `Hint: ${e.hint}`, slow(e, code)].filter(Boolean).join(' ')
    // An error already described carries its SQLSTATE in its message: it is said once.
    const title = e.message.endsWith(`(${code})`) ? e.message : `${e.message} (${code})`
    return { title, detail: detail || undefined }
  }
  return { title: error instanceof Error ? error.message : String(error) }
}

/** A session that cannot be used again: the login was refused, lost, or left in limbo. */
export function broken(error: unknown): boolean {
  const code = sqlState(error)
  if (!code) return /connection|socket|closed|terminated/i.test(String((error as Error)?.message))
  return /^(25P02|25001|08...|28...|57P0[123])$/.test(code)
}

/**
 * What a token says, unverified: PostgreSQL verifies it. Read only to name the role to ask
 * for. The claims are decoded by `jose`, as the issuer's own are, so that one library says
 * what a token is; what is not a compact JWS, or holds no claims set, says nothing here.
 */
export function claims(token: string): Record<string, unknown> {
  try {
    return decodeJwt(token)
  } catch {
    return {}
  }
}
/** The PostgreSQL role a token names: its claim, when it could be a role name at all. */
export function roleOf(token: string, claim: string): string | null {
  const value = claims(token)[claim]
  if (typeof value !== 'string' || !value || value.includes('\0')) return null
  return new TextEncoder().encode(value).length > 63 ? null : value
}
export function expiresAt(token: string): number | null {
  const exp = claims(token).exp
  return typeof exp === 'number' ? exp * 1000 : null
}

/** The interface is built for one version of the database, and says which way another differs. */
export function versionMismatch(installation?: string | null, built: string = VERSION) {
  const parts = (v: string) => v.split('.').map(Number)
  if (!installation || [installation, built].some((v) => !/^\d+\.\d+\.\d+$/.test(v))) return null
  const [a, b] = [parts(installation), parts(built)]
  const at = [0, 1, 2].find((i) => a[i] !== b[i])
  return at === undefined ? null : a[at]! < b[at]! ? 'older' : 'newer'
}

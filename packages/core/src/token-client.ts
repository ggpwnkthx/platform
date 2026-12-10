import { valueParsers } from './parsers.ts'
import { type Db, type Most, most, type Notice, type Result, TooMany } from './db.ts'

/**
 * Token logins for node-postgres and the drivers built on it (`pg` in the CLI, Neon's
 * serverless driver over a WebSocket in the page). Neither speaks OAUTHBEARER (RFC 7628) yet,
 * so the two SASL steps are answered here: the token goes to PostgreSQL 18, which checks it
 * and logs its holder in as their own role.
 *
 * A server that asks for a password instead — a managed PostgreSQL that takes the token of
 * its own identity service as one — is answered by the driver itself, with the same token as
 * the password. The token is never sent unless the server asks for the one or the other.
 */
const kvsep = '\x01'
// biome-ignore lint/suspicious/noExplicitAny: a mixin over either driver's Client
type AnyClient = new (...args: any[]) => any

/** The driver's Client, signing in with `config.token`. A pool takes it as its `Client`. */
export function withToken<C extends AnyClient>(Base: C): C {
  for (const hook of ['_handleAuthSASL', '_handleAuthSASLContinue'])
    if (typeof Base.prototype[hook] !== 'function')
      throw new Error(`The PostgreSQL driver no longer has ${hook}: token logins need porting`)
  return class TokenClient extends Base {
    readonly #token: string
    /** Whether the mechanism in hand is OAUTHBEARER, whose continuation is the failure report. */
    #bearer = false
    // biome-ignore lint/suspicious/noExplicitAny: the driver's own configuration, and a token
    constructor(...args: any[]) {
      // The password is the token: a server that asks for a password is handed the same
      // token the OAuth challenge would have carried.
      super({ ...args[0], password: String(args[0]?.token ?? '') })
      this.#token = String(args[0]?.token ?? '')
    }
    _handleAuthSASL(msg: { mechanisms: string[] }) {
      if (msg.mechanisms.includes('OAUTHBEARER')) {
        this.#bearer = true
        return this.connection.sendSASLInitialResponseMessage(
          'OAUTHBEARER',
          `n,,${kvsep}auth=Bearer ${this.#token}${kvsep}${kvsep}`
        )
      }
      // Any other mechanism is the driver's own, and its password is the token.
      this.#bearer = false
      return super._handleAuthSASL(msg)
    }
    // The server's only possible continuation of OAUTHBEARER is a failure report, which the
    // client acknowledges; every other mechanism continues as its own.
    // biome-ignore lint/suspicious/noExplicitAny: the driver's own SASL messages
    _handleAuthSASLContinue(msg: any) {
      if (this.#bearer) return this.connection.sendSCRAMClientFinalMessage(kvsep)
      return super._handleAuthSASLContinue(msg)
    }
  }
}

/** Dates and times stay as PostgreSQL wrote them; a bigint is a number while it safely can be. */
export const typeParsers = (types: { getTypeParser(oid: number, format?: string): unknown }) => ({
  getTypeParser(oid: number, format?: string) {
    return valueParsers[oid] ?? types.getTypeParser(oid, format)
  },
})

type Callback = (error: Error | null, result: unknown) => void
type Heard = (said: Notice) => void
type PgClient = {
  query(query: object | string, callback?: Callback): unknown
  on?(event: 'notice', heard: Heard): unknown
  off?(event: 'notice', heard: Heard): unknown
}
/** The driver's own Query, as far as it is told anything here. */
interface Sent {
  requiresPreparation(): boolean
  /** One row of the answer, as it comes off the wire: `length` is its size there. */
  handleDataRow(message: { length: number }): void
}
type QueryClass = new (config: { text: string; values?: unknown[] }) => Sent

/**
 * Holds a statement to what a page holds from one. The rows are counted as they come, with
 * the bytes PostgreSQL sent for them; past the bound they are dropped unread, and the caller
 * is told at once — the statement goes on answering until its session is thrown away.
 */
function bounded(query: Sent, limit: Most, over: (error: TooMany) => void): Sent {
  const read = query.handleDataRow.bind(query)
  let rows = 0
  let bytes = 0
  let stopped = false
  query.handleDataRow = (message) => {
    if (stopped) return
    rows += 1
    bytes += message.length
    if (rows <= limit.rows && bytes <= limit.bytes) return read(message)
    stopped = true
    over(new TooMany(limit, rows > limit.rows ? 'rows' : 'bytes'))
  }
  return query
}

/**
 * A node-postgres client as the platform's `Db`: one statement per query, always. A query
 * with no parameters would otherwise go through the simple protocol, which runs every
 * statement in the text; the driver's own Query is told to prepare it like any other.
 *
 * No statement answers with more than `limit`: one that would is refused as `TooMany`, and
 * the login it ran on is to be closed by whoever holds it.
 */
export function fromPg(client: PgClient, limit: Most = most): Db {
  const Query = (client.constructor as unknown as { Query: QueryClass }).Query
  if (typeof Query?.prototype?.handleDataRow !== 'function')
    throw new Error('The PostgreSQL driver no longer has handleDataRow: the bound needs porting')
  /** A statement sent, with what PostgreSQL says while it runs: a session runs one at a time. */
  const sent = <T>(query: () => Sent, answer: (result: unknown, said: Notice[]) => T) =>
    new Promise<T>((resolve, reject) => {
      const notices: Notice[] = []
      const heard: Heard = (said) => notices.push(said)
      client.on?.('notice', heard)
      client.query(bounded(query(), limit, reject), (error, result) => {
        client.off?.('notice', heard)
        if (error) reject(error)
        else resolve(answer(result, notices))
      })
    })
  return {
    query: <Row>(text: string, params: unknown[] = []) =>
      sent(
        () =>
          Object.assign(new Query({ text, values: params }), { requiresPreparation: () => true }),
        (result, notices) => Object.assign(result as Result<Row>, { notices })
      ),
    // The reader's own script: the simple protocol, so PostgreSQL splits it and answers each.
    exec: (text) =>
      sent(
        () => new Query({ text }),
        (result, notices) => {
          const all = [result].flat() as Result[]
          return all.map((one, at) => ({ ...one, notices: at === all.length - 1 ? notices : [] }))
        }
      ),
  }
}

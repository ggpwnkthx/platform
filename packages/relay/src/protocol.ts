import { expiresAt } from '@platform/core/db'
import type { Peer } from './channel.ts'
import { MAX_FRAME } from './limits.ts'
import type { Outcome } from './outcome.ts'

/** The client may not have the session: it ends without blaming the database. */
export class ClientError extends Error {
  constructor(
    /** How the session ends. */
    readonly outcome: Outcome = 'protocol_error',
    /** What the refusal is counted as. */
    readonly result: string = outcome
  ) {
    super('Refused')
  }
}

/** The database did not do what the protocol requires: the relay cannot go on. */
export class UpstreamError extends Error {
  constructor(readonly reason: 'protocol' | 'alpn' = 'protocol') {
    super('The upstream is not PostgreSQL')
  }
}

function requireClient(condition: boolean): void {
  if (!condition) throw new ClientError()
}

function requireUpstream(condition: boolean): void {
  if (!condition) throw new UpstreamError()
}

/** The browser's first message: a login, which names its user, or a cancellation. */
export async function startup(
  client: Peer,
  database: string
): Promise<{ packet: Buffer; user?: string }> {
  const head = await client.read(4)
  const size = head.readUInt32BE()
  requireClient(size >= 9 && size <= 10000)
  const body = await client.read(size - 4)
  const packet = Buffer.concat([head, body])
  const code = body.readUInt32BE()
  if (code === 80877102) {
    requireClient(size >= 16 && size <= 268)
    return { packet }
  }
  requireClient(code === 196608 || code === 196610)
  let fields: string[]
  try {
    fields = new TextDecoder('utf-8', { fatal: true }).decode(body.subarray(4)).split('\0')
  } catch {
    // Bytes that are not text are the client's own: nothing else is read of them.
    throw new ClientError()
  }
  requireClient(fields.pop() === '' && fields.pop() === '' && fields.length % 2 === 0)
  const params = new Map<string, string>()
  for (let i = 0; i < fields.length; i += 2) {
    const key = fields[i] as string
    requireClient(
      ['user', 'database', 'application_name', 'client_encoding'].includes(key) && !params.has(key)
    )
    params.set(key, fields[i + 1] as string)
  }
  const user = params.get('user') ?? ''
  requireClient(params.get('database') === database && user !== '' && Buffer.byteLength(user) <= 63)
  return { packet, user }
}

/** One framed message, of the kind the check says it may be. */
async function frame(peer: Peer, check: (condition: boolean) => void): Promise<Buffer> {
  const header = await peer.read(5)
  const size = header.readUInt32BE(1)
  check(size >= 4 && size <= MAX_FRAME)
  return size === 4 ? header : Buffer.concat([header, await peer.read(size - 4)])
}

/** AuthenticationSASL, 21 bytes long, offering the one mechanism. */
const challenge = Buffer.from('R\0\0\0\x15\0\0\0\x0aOAUTHBEARER\0\0', 'latin1')
/** AuthenticationOk. */
const accepted = Buffer.from('R\0\0\0\x08\0\0\0\0', 'latin1')

/** The authentication request a frame carries, when it is one: its code, and nothing else. */
const request = (message: Buffer): number | undefined =>
  message[0] === 82 && message.length >= 9 ? message.readUInt32BE(5) : undefined

/**
 * The time the token of a cleartext password ends, when the password is a token. A password
 * the upstream asks for in another way — hashed, or in a SASL exchange — is not read, and the
 * session then has its whole lifetime.
 */
function passwordExpiry(response: Buffer): number {
  const token = response
    .subarray(5, response.length - (response.at(-1) === 0 ? 1 : 0))
    .toString('latin1')
  return token.split('.').length === 3 ? (expiresAt(token) ?? Infinity) : Infinity
}

/** The session's opening after the login: its backend key, and what it says up to ReadyForQuery. */
async function opened(client: Peer, db: Peer): Promise<string | undefined> {
  let key: string | undefined
  while (true) {
    const message = await frame(db, requireUpstream)
    if (message[0] === 75) {
      requireUpstream(message.length >= 13 && message.length <= 265)
      key = message.subarray(5).toString('hex')
    }
    client.write(message)
    if (message[0] === 90) return key
  }
}

/**
 * The login of an upstream that asks for a password and takes the token as it — a managed
 * PostgreSQL with an identity service of its own. Every request and the browser's answer to it
 * are carried; nothing of them is read but when a cleartext password says its token ends. The
 * upstream that asks for anything else is not one this relay carries.
 */
async function byPassword(
  client: Peer,
  db: Peer,
  packet: Buffer,
  admit: (expiry: number) => void
): Promise<string | undefined> {
  db.write(packet)
  let expiry = Infinity
  for (let round = 0; round < 8; round++) {
    const reply = await frame(db, requireUpstream)
    if (reply[0] === 69) {
      client.write(reply)
      throw new ClientError()
    }
    const code = request(reply)
    requireUpstream(code !== undefined)
    client.write(reply)
    if (code === 0) {
      admit(expiry)
      return opened(client, db)
    }
    // Cleartext password (3), MD5 password (5), SASL (10) and its continuation (11) are
    // answered by the browser. SASL final (12) is the server's own, and needs no answer.
    requireUpstream(code === 3 || code === 5 || code === 10 || code === 11 || code === 12)
    if (code === 12) continue
    const response = await frame(client, requireClient)
    requireClient(response[0] === 112)
    if (code === 3) expiry = passwordExpiry(response)
    db.write(response)
  }
  throw new UpstreamError()
}

/**
 * The login, frame by frame, and the session's opening after it. `admit` is asked once the
 * database has accepted the login, with the time the token expires if it says one, and throws
 * when the session may not be had. The answer is the session's backend key. `how` is the login
 * the upstream is to ask for: its own OAuth challenge, or a password.
 */
export async function authenticate(
  client: Peer,
  db: Peer,
  packet: Buffer,
  admit: (expiry: number) => void,
  how: 'oauth' | 'password' = 'oauth'
): Promise<string | undefined> {
  if (how === 'password') return byPassword(client, db, packet, admit)
  db.write(packet)
  const first = await frame(db, requireUpstream)
  // The server must ask for OAUTHBEARER before the login is forwarded any further.
  requireUpstream(first.equals(challenge))
  client.write(first)
  const response = await frame(client, requireClient)
  requireClient(
    response[0] === 112 && response.subarray(5, 17).equals(Buffer.from('OAUTHBEARER\0'))
  )
  db.write(response)
  let reply = await frame(db, requireUpstream)
  // RFC 7628 errors carry discovery data, followed by the client's acknowledgement.
  if (reply[0] === 82 && reply.length >= 9 && reply.readUInt32BE(5) === 11) {
    client.write(reply)
    const ack = await frame(client, requireClient)
    requireClient(ack.equals(Buffer.from([112, 0, 0, 0, 5, 1])))
    db.write(ack)
    reply = await frame(db, requireUpstream)
  }
  if (reply[0] === 69) {
    client.write(reply)
    throw new ClientError()
  }
  requireUpstream(reply.equals(accepted))
  // Only shorten the lifetime after the database has validated this exchange.
  // biome-ignore lint/suspicious/noControlCharactersInRegex: the SASL frame is delimited by \x01
  const bearer = /\x01auth=Bearer ([^\x01]+)\x01/i.exec(response.toString('latin1', 21))
  admit((bearer && expiresAt(bearer[1] as string)) ?? Infinity)
  client.write(reply)
  return opened(client, db)
}

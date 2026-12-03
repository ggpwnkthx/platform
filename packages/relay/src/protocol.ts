import { expiresAt } from '@platform/core/db'
import type { Peer } from './channel.ts'
import { MAX_FRAME } from './limits.ts'

/** The client's packets were wrong: the session ends without blaming the database. */
export class ClientError extends Error {}

/** The database did not do what the protocol requires: the relay cannot go on. */
export class UpstreamError extends Error {}

function requireClient(condition: boolean): void {
  if (!condition) throw new ClientError('Protocol rejected')
}

function requireUpstream(condition: boolean): void {
  if (!condition) throw new UpstreamError('Protocol rejected')
}

// Consume exactly one field, leaving pipelined bytes in the bounded channel.
async function read(peer: Peer, count: number): Promise<Buffer> {
  const bytes = await peer.read(count)
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
}

/** What the browser's first message said: a login, or the cancellation of one. */
export type Startup =
  | { kind: 'login'; user: string; packet: Buffer }
  | { kind: 'cancel'; cancel: Buffer }

export async function startup(client: Peer, database: string): Promise<Startup> {
  const size = (await read(client, 4)).readUInt32BE()
  requireClient(size >= 9 && size <= 10000)
  const body = await read(client, size - 4)
  const code = body.readUInt32BE()
  if (code === 80877102) {
    requireClient(size >= 16 && size <= 268)
    return { kind: 'cancel', cancel: Buffer.concat([lengthWord(size), body]) }
  }
  requireClient(code === 196608 || code === 196610)
  const fields = new TextDecoder('utf-8', { fatal: true }).decode(body.subarray(4)).split('\0')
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
  return {
    kind: 'login',
    user,
    packet: Buffer.concat([lengthWord(size), body]),
  }
}

function lengthWord(value: number): Buffer {
  const bytes = Buffer.alloc(4)
  bytes.writeUInt32BE(value)
  return bytes
}

/** One framed message, of the kind the check says it may be. */
async function frame(peer: Peer, check: (condition: boolean) => void): Promise<Buffer> {
  const header = await read(peer, 5)
  const size = header.readUInt32BE(1)
  check(size >= 4 && size <= MAX_FRAME)
  return size === 4 ? header : Buffer.concat([header, await read(peer, size - 4)])
}

const challenge = Buffer.concat([
  Buffer.from('R'),
  lengthWord(21),
  lengthWord(10),
  Buffer.from('OAUTHBEARER\0\0'),
])

export async function authenticate(
  client: Peer,
  db: Peer,
  packet: Buffer,
  admit: (expiry: number | null) => boolean
): Promise<string | undefined> {
  await db.write(packet)
  const first = await frame(db, requireUpstream)
  // The server must ask for OAUTHBEARER before the login is forwarded any further.
  requireUpstream(first.equals(challenge))
  await client.write(first)
  const response = await frame(client, requireClient)
  requireClient(
    response[0] === 112 && response.subarray(5, 17).equals(Buffer.from('OAUTHBEARER\0'))
  )
  await db.write(response)
  let reply = await frame(db, requireUpstream)
  // RFC 7628 errors carry discovery data, followed by the client's acknowledgement.
  if (reply[0] === 82 && reply.length >= 9 && reply.readUInt32BE(5) === 11) {
    await client.write(reply)
    const ack = await frame(client, requireClient)
    requireClient(ack.equals(Buffer.from([112, 0, 0, 0, 5, 1])))
    await db.write(ack)
    reply = await frame(db, requireUpstream)
  }
  if (reply[0] === 69) {
    await client.write(reply)
    throw new ClientError('Login refused')
  }
  requireUpstream(reply.equals(Buffer.concat([Buffer.from('R'), lengthWord(8), lengthWord(0)])))
  // Only shorten the lifetime after the database has validated this exchange.
  // biome-ignore lint/suspicious/noControlCharactersInRegex: the SASL frame is delimited by \x01
  const bearer = /\x01auth=Bearer ([^\x01]+)\x01/i.exec(response.toString('latin1', 21))
  const expiry = bearer ? expiresAt(bearer[1] as string) : null
  requireClient(admit(expiry))
  await client.write(reply)
  let key: string | undefined
  while (true) {
    const message = await frame(db, requireUpstream)
    if (message[0] === 75) {
      requireUpstream(message.length >= 13 && message.length <= 265)
      key = message.subarray(5).toString('hex')
    }
    await client.write(message)
    if (message[0] === 90) return key
  }
}

/**
 * The password login, read from bytes: what a managed PostgreSQL asks for, what the relay
 * carries of it, and what it refuses. The relay reads nothing of the exchange but when a
 * password sent in the clear says its token ends.
 */
import { describe, expect, test } from 'bun:test'
import { Peer } from '../src/channel.ts'
import { MAX_FRAME } from '../src/limits.ts'
import { authenticate, ClientError, UpstreamError } from '../src/protocol.ts'
import {
  auth,
  backendKey,
  cleartext,
  fed,
  md5,
  message,
  password,
  read,
  start,
  tokenExpiringAt,
  word,
} from './wire.ts'

/** A frame of a length the protocol allows, over bytes that are not an answer. */
const notAnswer = (seed: number, length: number) => message('q', Buffer.alloc(length, seed))

describe('the answer to a password request', () => {
  /** The database's end, which asks what it is given and then accepts the answer. */
  const database = (...asked: Buffer[]) => {
    const peer = new Peer(() => undefined)
    peer.push(Buffer.concat([...asked, auth(0), message('K', backendKey), message('Z', word(0))]))
    return peer
  }
  const carried = (bytes: Buffer, asked: Buffer[], admitted: (at: number) => void = () => {}) =>
    read(authenticate(fed(bytes, 1, MAX_FRAME), database(...asked), start, admitted, 'password'))

  test('is carried, and the session opens with the backend key', async () => {
    let expiry = 0
    const key = await authenticate(
      fed(password(), 1, MAX_FRAME),
      database(cleartext),
      start,
      (at) => {
        expiry = at
      },
      'password'
    )
    expect(key).toBe(backendKey.toString('hex'))
    // A password that is not a token says nothing of when it ends.
    expect(expiry).toBe(Infinity)
  })

  test('a token sent in the clear ends the session when it does', async () => {
    let expiry = 0
    await carried(password(tokenExpiringAt(4102444800)), [cleartext], (at) => {
      expiry = at
    })
    expect(expiry).toBe(4102444800 * 1000)
  })

  test('a hashed password is not read, and the session has its whole lifetime', async () => {
    let expiry = 0
    await carried(password(tokenExpiringAt(4102444800)), [md5], (at) => {
      expiry = at
    })
    expect(expiry).toBe(Infinity)
  })

  test('that is not an answer, is refused as the client’s own', async () => {
    expect(await carried(notAnswer(7, 40), [cleartext])).toBeInstanceOf(ClientError)
  })

  test('an upstream that asks for anything else is an upstream failure', async () => {
    for (const asked of [auth(2), auth(7), message('S', Buffer.from('x\0'))])
      expect(await carried(password(), [asked])).toBeInstanceOf(UpstreamError)
  })
})

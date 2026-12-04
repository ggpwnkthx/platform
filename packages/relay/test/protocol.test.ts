/**
 * The login, read from bytes that are not a login. Whatever a client sends, the relay refuses
 * it as the client's own fault: it never waits for more than the peer holds, never reads past
 * what it has, and never throws anything but that.
 */
import { describe, expect, test } from 'bun:test'
import { Peer } from '../src/channel.ts'
import { MAX_FRAME } from '../src/limits.ts'
import { authenticate, ClientError, startup } from '../src/protocol.ts'
import { answer, auth, backendKey, challenge, message, packet, start, word } from './wire.ts'

/** The most a startup packet may declare, and the most a frame may. */
const MOST_STARTUP = 10_000

/** Bytes that are the same on every run: a counter, spread over the whole range. */
function sample(seed: number, length: number): Buffer {
  const bytes = Buffer.alloc(length)
  let state = seed >>> 0
  for (let at = 0; at < length; at++) {
    state = (state * 1664525 + 1013904223) >>> 0
    bytes[at] = state >>> 24
  }
  return bytes
}

/** A startup packet of a length the protocol allows, over bytes that are not a login. */
const nonsense = (seed: number, length: number) => packet(sample(seed, length))

/** A valid startup packet with a few of its bytes changed. */
function mutated(seed: number): Buffer {
  const bytes = Buffer.from(start)
  const state = sample(seed, 8)
  for (let at = 0; at < 1 + (state[0]! % 3); at++)
    bytes[state[at + 1]! % bytes.length] = state[at + 4]!
  return bytes
}

/** A frame of a length the protocol allows, over bytes that are not the mechanism. */
const notSasl = (seed: number, length: number) => message('q', sample(seed, length))

/**
 * A peer that holds `bytes` and as much again as the next read of them may ask for: the
 * length declared at `at`, up to the most the protocol allows there, so that no read waits.
 */
function fed(bytes: Buffer, at: number, most: number): Peer {
  const peer = new Peer(() => undefined)
  peer.push(bytes)
  const declared = bytes.length >= at + 4 ? bytes.readUInt32BE(at) : 0
  const wanted = declared + (at ? 1 : 0)
  if (declared <= most && wanted > bytes.length) peer.push(Buffer.alloc(wanted - bytes.length))
  return peer
}

/** What the relay made of them: its refusal, or what it read. */
const read = async (work: Promise<unknown>) => work.catch((error: unknown) => error)
const startupOf = (bytes: Buffer, database = 'app') =>
  read(startup(fed(bytes, 0, MOST_STARTUP), database))
const cancel = packet(Buffer.concat([word(80877102), backendKey]))

describe('a startup packet', () => {
  test('is read whole, and names the user and the database', async () => {
    expect(await startup(fed(start, 0, MOST_STARTUP), 'app')).toMatchObject({ user: 'reader' })
  })

  test('for another database, or with a name too long, is refused', async () => {
    const other = packet(
      Buffer.concat([word(196608), Buffer.from('user\0reader\0database\0elsewhere\0\0')])
    )
    const long = packet(
      Buffer.concat([word(196608), Buffer.from(`user\0${'r'.repeat(64)}\0database\0app\0\0`)])
    )
    expect(await startupOf(other)).toBeInstanceOf(ClientError)
    expect(await startupOf(long)).toBeInstanceOf(ClientError)
  })

  test('that declares a length it may not have is refused', async () => {
    for (const size of [0, 8, MOST_STARTUP + 1, 0xffffffff])
      expect(await startupOf(Buffer.concat([word(size), Buffer.alloc(8)]))).toBeInstanceOf(
        ClientError
      )
  })

  test('that is a cancellation is carried, and one of a wrong size is not', async () => {
    expect(await startupOf(cancel)).not.toHaveProperty('user')
    expect(await startupOf(packet(word(80877102)))).toBeInstanceOf(ClientError)
  })

  test('whatever its bytes are, is refused as the client’s own or is a packet', async () => {
    for (let seed = 1; seed <= 500; seed++) {
      for (const bytes of [nonsense(seed, 5 + (seed % 200)), mutated(seed)]) {
        const said = await startupOf(bytes)
        expect(said instanceof ClientError || 'packet' in (said as object)).toBe(true)
      }
    }
  })
})

describe('the answer to the challenge', () => {
  /** The database's end, which has asked for OAUTHBEARER and then accepts the token. */
  const database = () => {
    const peer = new Peer(() => undefined)
    peer.push(Buffer.concat([challenge, auth(0), message('K', backendKey), message('Z', word(0))]))
    return peer
  }

  test('is carried, and the session opens with the backend key', async () => {
    let expiry = 0
    const key = await authenticate(fed(answer('a.b.c'), 1, MAX_FRAME), database(), start, (at) => {
      expiry = at
    })
    expect(key).toBe(backendKey.toString('hex'))
    // A token that says nothing of when it ends leaves the session its whole lifetime.
    expect(expiry).toBe(Infinity)
  })

  test('that is longer than a frame, or is not the mechanism, is refused', async () => {
    const tooLong = Buffer.concat([Buffer.from('p'), word(MAX_FRAME + 1), Buffer.alloc(8)])
    const other = message('p', Buffer.from('SCRAM-SHA-256\0'))
    for (const bytes of [tooLong, other])
      expect(
        await read(authenticate(fed(bytes, 1, MAX_FRAME), database(), start, () => undefined))
      ).toBeInstanceOf(ClientError)
  })

  test('whatever its bytes are, is refused as the client’s own', async () => {
    for (let seed = 1; seed <= 500; seed++) {
      const said = await read(
        authenticate(fed(notSasl(seed, 1 + (seed % 100)), 1, MAX_FRAME), database(), start, () => {
          /* admitted */
        })
      )
      expect(said).toBeInstanceOf(ClientError)
    }
  })
})

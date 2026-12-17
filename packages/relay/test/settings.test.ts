import { test, expect } from 'bun:test'
import { startup } from '../src/protocol.ts'
import { Peer } from '../src/channel.ts'
import { settings } from '../src/server.ts'

/** A startup packet, as the browser would send it. */
function peer(user: string, db: string, extra: string[] = []): Peer {
  const fields = ['user', user, 'database', db, ...extra, '', '']
  const body = Buffer.from(fields.join('\0'))
  const header = Buffer.alloc(8)
  header.writeUInt32BE(8 + body.length)
  header.writeUInt32BE(196610, 4)
  const end = new Peer(() => {})
  end.push(header)
  end.push(body)
  return end
}

test('rejects a repeated or unknown startup field, and a user that is not named', async () => {
  // What a startup packet names is read in protocol.test.ts; these are the fields it will
  // not carry.
  for (const input of [
    peer('reader', 'app', ['user', 'reader']),
    peer('reader', 'app', ['options', '']),
    peer('', 'app'),
  ])
    await expect(startup(input, 'app')).rejects.toThrow()
})

test('rejects wildcard and plaintext site origins', () => {
  for (const origin of ['*', 'http://localhost', 'https://app.example/path'])
    expect(() => settings({ RELAY_ORIGINS: origin })).toThrow()
})

test('rejects an upstream login or ALPN it does not carry', () => {
  for (const [key, value] of [
    ['RELAY_UPSTREAM_AUTH', 'basic'],
    ['RELAY_UPSTREAM_ALPN', 'maybe'],
  ])
    expect(() =>
      settings({ RELAY_ORIGINS: 'https://app.example', [key as string]: value })
    ).toThrow(`Invalid ${key}`)
})

test('the relay behind an edge holds no certificate and counts by the address forwarded', () => {
  const behind = {
    RELAY_ORIGINS: 'https://app.example',
    PGDATABASE: 'app',
    PGHOST: 'db.example',
    RELAY_TLS: 'off',
    RELAY_PEER: 'forwarded',
  }
  const relay = settings(behind)
  expect(relay.cert).toBeUndefined()
  expect(relay.key).toBeUndefined()
  expect(relay.peer).toBe('forwarded')
  // A relay that holds TLS for the browser is one a client speaks to, and a client writes that
  // header as it likes: the two settings go together or not at all.
  expect(() => settings({ ...behind, RELAY_TLS: 'required' })).toThrow(/needs RELAY_TLS=off/)
  for (const [key, value] of [
    ['RELAY_TLS', 'maybe'],
    ['RELAY_PEER', 'proxy'],
  ])
    expect(() => settings({ ...behind, [key as string]: value })).toThrow(`Invalid ${key}`)
})

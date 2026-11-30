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
  end.push(new Uint8Array(header))
  end.push(new Uint8Array(body))
  return end
}

test('rejects ambiguous startup fields and enforces a single database', async () => {
  expect(await startup(peer('reader', 'app'), 'app')).toMatchObject({
    kind: 'login',
    user: 'reader',
  })
  for (const input of [
    peer('reader', 'other'),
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

import { afterAll, beforeAll, expect, test } from 'bun:test'
import { PGlite } from '@electric-sql/pglite'
import { PGLiteSocketServer } from '@electric-sql/pglite-socket'
import { transaction } from '@platform/core'
import { DriverSocket } from '@platform/relay/testkit'
import { connect, openSession } from '../src/session/connect.ts'
import { cert, relayTo, stopRelays, tokenServer } from './fake.ts'

/**
 * The page's own login, through the relay: the token the reader signed in with, the role it
 * names, and the statements that follow.
 */
let fake: Awaited<ReturnType<typeof tokenServer>>
let pglite: PGLiteSocketServer
beforeAll(async () => {
  pglite = new PGLiteSocketServer({
    db: await PGlite.create(),
    port: 54399,
    host: '127.0.0.1',
    maxConnections: 10,
  })
  await pglite.start()
  fake = await tokenServer('the.right.token', { host: '127.0.0.1', port: 54399 })
  // The browser's socket trusts the relay's certificate and names the site's origin.
  const { neonConfig } = await import('@neondatabase/serverless')
  neonConfig.webSocketConstructor = class extends DriverSocket {
    constructor(url: string) {
      super(url, cert)
    }
  }
})
afterAll(async () => {
  stopRelays()
  fake.close()
  await pglite.stop()
})

test('the page logs in with its token, through the relay, as the role it names', async () => {
  const login = {
    relay: relayTo(fake),
    database: 'platform',
    role: 'alice@example.com',
    token: 'the.right.token',
  }
  const db = await connect(login)
  db.close()
  // The relay read the startup packet, and passed the token on to the database.
  expect(fake.bearer).toBe('the.right.token')
  // A token the database will not accept is refused, and the page is told why.
  const refused = await connect({ ...login, token: 'another.token' }).catch((error) => error)
  expect(refused).toMatchObject({ code: '28000' })
})

test('the session says its timeouts once it is open, not in the startup packet', async () => {
  const db = await connect({
    relay: relayTo(fake),
    database: 'platform',
    role: 'alice@example.com',
    token: 'the.right.token',
    statementTimeoutMs: 12345,
  })
  const said = await db.query('SHOW statement_timeout')
  expect(said.rows[0]).toMatchObject({ statement_timeout: '12345ms' })
  db.close()
})

test('statements travel through the relay to a real PostgreSQL and back', async () => {
  const db = await connect({
    relay: relayTo(fake),
    database: 'platform',
    role: 'alice@example.com',
    token: 'the.right.token',
  })
  const found = await db.query(
    `SELECT $1::int + 1 AS n, now() AS at, '{"a":[1]}'::jsonb AS j, 7::int8 AS big`,
    [41]
  )
  expect(found.rows[0]).toMatchObject({ n: 42, j: { a: [1] }, big: 7 })
  expect(typeof found.rows[0]!.at).toBe('string')
  expect(found.fields.map((f) => f.name)).toEqual(['n', 'at', 'j', 'big'])
  // One statement per query: a second one in the same text is PostgreSQL's to refuse.
  expect(await db.query('SELECT 1; SELECT 2').catch((e) => e.code)).toBe('42601')
  db.close()
})

test('a sign-in keeps its logins: two things at once, a transaction to itself, a login of its own', async () => {
  const session = openSession({
    relay: relayTo(fake),
    database: 'platform',
    role: 'alice@example.com',
    token: 'the.right.token',
  })
  await session.query('CREATE TABLE IF NOT EXISTS kept (n int)')
  const [one, two] = await Promise.all([
    session.query('SELECT 1 AS n'),
    session.query('SELECT 2 AS n'),
  ])
  expect([one.rows[0], two.rows[0]]).toEqual([{ n: 1 }, { n: 2 }])
  const failed = session.exclusive((db) =>
    transaction(db, async () => {
      await db.query('INSERT INTO kept VALUES (1)')
      await db.query('SELECT 1/0')
    })
  )
  expect(await failed.catch((e) => e.code)).toBe('22012')
  expect((await session.query('SELECT count(*)::int AS n FROM kept')).rows[0]).toEqual({ n: 0 })
  expect((await session.own((db) => db.query('SELECT 3 AS n'))).rows[0]).toEqual({ n: 3 })
  await session.close()
})

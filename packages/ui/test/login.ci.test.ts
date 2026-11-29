import { expect, test } from 'bun:test'
import { startRelay } from '@platform/relay'
import { connect } from '../src/session/connect.ts'
import { startIssuer } from './issuer.ts'

/**
 * The token login against a real PostgreSQL 18, with the token validator the deployment's
 * own image carries. It runs where such a server is: in the checks, where the image is
 * built, the server is started, and an issuer is stood in for Dex. Everywhere else it is
 * skipped, and what it proves is proved by the stand-in the other test uses.
 *
 *   TEST_ADMIN_URL   postgres://installer@example.com@127.0.0.1:54329/postgres
 *   TEST_OIDC_ISSUER  http://127.0.0.1:54330
 */
const admin = process.env.TEST_ADMIN_URL
const issuerUrl = process.env.TEST_OIDC_ISSUER
const here = Boolean(admin && issuerUrl)

test.skipIf(!here)('a token signs in as the role it names, and PostgreSQL judges it', async () => {
  const target = new URL(admin!)
  const role = decodeURIComponent(target.username)
  const database = target.pathname.replace(/^\//, '')
  const issuer = await startIssuer(issuerUrl!)
  const relay = startRelay({
    upstream: { host: target.hostname, port: Number(target.port || 5432) },
    port: 0,
    allowedOrigins: [],
  })
  const login = async (token: string) =>
    connect({
      relay: `ws://127.0.0.1:${relay.port}/`,
      database,
      role,
      token,
    })
  try {
    // The token names the role: PostgreSQL checks it, and logs its holder in as themselves.
    const db = await login(await issuer.token({ email: role }))
    const found = await db.query('SELECT current_user AS role, current_database() AS database')
    expect(found.rows[0]).toMatchObject({ role, database })
    db.close()

    // A token that names another role is refused: PostgreSQL is the judge, and the token
    // is the only way in.
    const refused = await login(await issuer.token({ email: 'nobody@example.com' })).catch(
      (error: unknown) => error
    )
    expect(refused).toMatchObject({ code: '28000' })
  } finally {
    relay.stop()
    issuer.stop()
  }
})

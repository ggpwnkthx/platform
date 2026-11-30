import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { startRelay } from '@platform/relay'
import { certificate, DriverSocket } from '@platform/relay/testkit'
import { connect } from '../src/session/connect.ts'
import { startIssuer } from './issuer.ts'

/**
 * The token login against a real PostgreSQL 18, with the token validator the deployment's
 * own image carries. It runs where such a server is: in the checks, where the image is
 * built, the server is started, and an issuer is stood in for Dex. Everywhere else it is
 * skipped, and what it proves is proved by the stand-in the other test uses.
 *
 * The relay speaks to PostgreSQL over TLS, with the protocol's own ALPN, so the server
 * needs a certificate the relay trusts.
 *
 *   TEST_ADMIN_URL    postgres://installer@example.com@127.0.0.1:54329/postgres
 *   TEST_OIDC_ISSUER  http://127.0.0.1:54330
 *   TEST_PG_CA        the file that holds the authority that signed the server's certificate
 */
const admin = process.env.TEST_ADMIN_URL
const issuerUrl = process.env.TEST_OIDC_ISSUER
const caFile = process.env.TEST_PG_CA
const here = Boolean(admin && issuerUrl && caFile)

test.skipIf(!here)('a token signs in as the role it names, and PostgreSQL judges it', async () => {
  const target = new URL(admin!)
  const role = decodeURIComponent(target.username)
  const database = target.pathname.replace(/^\//, '')
  const issuer = await startIssuer(issuerUrl!)
  const { cert, key } = certificate()
  const relay = startRelay({
    cert,
    key,
    ca: readFileSync(caFile!),
    host: target.hostname,
    port: Number(target.port || 5432),
    database,
    origins: ['https://app.example'],
    listen: 'localhost',
    listenPort: 0,
    max: 10,
    perRole: 4,
    perIP: 4,
    ttl: 60,
  })
  const { neonConfig } = await import('@neondatabase/serverless')
  neonConfig.webSocketConstructor = class extends DriverSocket {
    constructor(url: string) {
      super(url, cert)
    }
  }
  const login = async (token: string) =>
    connect({
      relay: `wss://localhost:${relay.port}/pg`,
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

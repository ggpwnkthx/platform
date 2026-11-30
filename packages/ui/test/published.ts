/**
 * The published interface's own path, in a real browser: sign in through an issuer, then
 * PostgreSQL's protocol over a WebSocket through the relay. Run by `bun run test:e2e`.
 *
 * The issuer here is a stand-in that vouches for one address, and the PostgreSQL behind the
 * relay (PGlite, over a socket) signs nobody in, so this proves the transport and the sign-in
 * round trip — not PostgreSQL 18's check of the token, which needs the real server.
 *
 * The relay holds TLS for the browser and speaks PostgreSQL's protocol to PostgreSQL, so the
 * database behind it is reached through a validator that answers the challenge.
 */
import { PGlite } from '@electric-sql/pglite'
import { PGLiteSocketServer } from '@electric-sql/pglite-socket'
import { pgliteParsers } from '@platform/core/pglite'
import { startRelay } from '@platform/relay'
import { certificate } from '@platform/relay/testkit'
import { Upstream } from '@platform/relay/upstream'

const text = (path: string) => Bun.file(new URL(`../../../${path}`, import.meta.url)).text()
const site = `http://localhost:${process.env.PLATFORM_SITE_PORT ?? 5180}`
const issuer = 'http://localhost:5560'

const pg = await PGlite.create({ parsers: pgliteParsers })
for (const file of [
  'migrations/0001_platform.sql',
  'examples/newsroom/apply/schema.sql',
  'examples/newsroom/apply/demo.sql',
])
  await pg.exec(await text(file))
await new PGLiteSocketServer({ db: pg, port: 54420, host: '127.0.0.1', maxConnections: 10 }).start()

// The token is signed as an issuer signs one, with a key made for the occasion.
const signing = await crypto.subtle.generateKey(
  {
    name: 'RSASSA-PKCS1-v1_5',
    modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]),
    hash: 'SHA-256',
  },
  false,
  ['sign', 'verify']
)
const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
const jwt = async (claims: object) => {
  const signed = `${part({ alg: 'RS256', typ: 'JWT' })}.${part(claims)}`
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    signing.privateKey,
    Buffer.from(signed)
  )
  return `${signed}.${Buffer.from(signature).toString('base64url')}`
}

/**
 * Whether a bearer is one this issuer signed, and has not expired.
 *
 * The validator in front of the database checks the token the way PostgreSQL's own does:
 * the signature first, and the claims after it. Here the token is the one the issuer above
 * signed, and nobody else's.
 */
const signed = async (bearer: string): Promise<boolean> => {
  const [header, payload, signature] = bearer.split('.')
  if (!header || !payload || !signature) return false
  const valid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    signing.publicKey,
    Buffer.from(signature, 'base64url'),
    new TextEncoder().encode(`${header}.${payload}`)
  )
  if (!valid) return false
  const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
    email?: string
    exp?: number
  }
  return claims.email === 'admin@example.com' && (claims.exp ?? 0) * 1000 > Date.now()
}

// The validator in front of the database: it checks the bearer, and the session it opens
// is the database's.
const { cert, key } = certificate()
const upstream = new Upstream(cert, key, signed, {
  host: '127.0.0.1',
  port: 54420,
})
await upstream.listen()
const relay = startRelay({
  cert,
  key,
  ca: cert,
  host: 'localhost',
  port: upstream.port,
  database: 'postgres',
  origins: [site],
  listen: 'localhost',
  listenPort: 5181,
  max: 10,
  perRole: 4,
  perIP: 4,
  ttl: 60,
})

const cors = { 'access-control-allow-origin': site }
Bun.serve({
  port: 5560,
  async fetch(request) {
    const url = new URL(request.url)
    if (url.pathname === '/.well-known/openid-configuration')
      return Response.json(
        { issuer, authorization_endpoint: `${issuer}/auth`, token_endpoint: `${issuer}/token` },
        { headers: cors }
      )
    if (url.pathname === '/auth')
      return Response.redirect(
        `${url.searchParams.get('redirect_uri')}?code=one&state=${url.searchParams.get('state')}`
      )
    const claims = { iss: issuer, sub: '1', aud: 'platform-console', email: 'admin@example.com' }
    const now = Math.floor(Date.now() / 1000)
    return Response.json(
      {
        token_type: 'Bearer',
        expires_in: 3600,
        access_token: 'opaque',
        id_token: await jwt({ ...claims, iat: now, exp: now + 3600 }),
      },
      { headers: cors }
    )
  },
})
console.log(`ready: the relay on ${relay.port}, the issuer on 5560`)

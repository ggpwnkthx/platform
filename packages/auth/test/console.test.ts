/**
 * The platform's interface signs in the way packages/ui/src/session/signin.ts does: openid-client
 * 6.9.1, a public client, authorization code with PKCE, `openid email`, and the token it keeps
 * is whichever of the two is a JWT, whose `email` names the PostgreSQL role.
 */
import { afterAll, describe, expect, test } from 'bun:test'
import { createRemoteJWKSet, jwtVerify } from 'jose'
import * as oidc from 'openid-client'
import { claims, HASH, header, PASSWORD, passwordSignIn, post, start, visit } from './helpers.ts'

const idp = await start()
afterAll(() => idp.stop())
const discover = (clientId = 'platform-console') =>
  oidc.discovery(new URL(idp.issuer), clientId, undefined, oidc.None(), {
    execute: [oidc.allowInsecureRequests],
  })

async function consoleSignIn(email = 'admin@example.test', password = PASSWORD) {
  const config = await discover()
  const verifier = oidc.randomPKCECodeVerifier()
  const state = oidc.randomState()
  const address = oidc.buildAuthorizationUrl(config, {
    redirect_uri: 'https://app.example.test/',
    scope: 'openid email',
    code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
    code_challenge_method: 'S256',
    state,
  })
  const back = await passwordSignIn(address.href, email, password)
  expect(back.response.status).toBe(303)
  expect(back.location.startsWith('https://app.example.test/?')).toBe(true)
  const tokens = await oidc.authorizationCodeGrant(config, new URL(back.location), {
    pkceCodeVerifier: verifier,
    expectedState: state,
  })
  return { tokens, back, verifier }
}

describe('the interface signs in', () => {
  test('authorization code with PKCE, as openid-client does it', async () => {
    const { tokens } = await consoleSignIn()
    const token = [tokens.access_token, tokens.id_token].find((t) => t?.split('.').length === 3)!
    expect(token).toBe(tokens.access_token)
    expect(claims(token)).toMatchObject({
      iss: idp.issuer,
      aud: 'platform-console',
      email: 'admin@example.test',
      email_verified: true,
    })
    expect(claims(tokens.id_token!).email).toBe('admin@example.test')
    expect(tokens.token_type).toBe('bearer')
    expect(claims(token).exp - claims(token).iat).toBe(24 * 3600)
  })

  test('the tokens verify against the published keys, as PostgreSQL validates them', async () => {
    const { tokens } = await consoleSignIn()
    const { payload } = await jwtVerify(
      tokens.access_token,
      createRemoteJWKSet(new URL(`${idp.issuer}/keys`)),
      {
        issuer: idp.issuer,
      }
    )
    expect(payload.email).toBe('admin@example.test')
    // pg_oidc_validator reads the token's kid, and finds that key among the published ones.
    // The shape of a published key is checked once, in storage.test.ts.
    const { kid } = header(tokens.access_token)
    const { keys } = (await (await fetch(`${idp.issuer}/keys`)).json()) as {
      keys: Record<string, string>[]
    }
    expect(keys.find((k) => k.kid === kid)).toBeTruthy()
  })

  test('the subject is the one Dex gives the same account', async () => {
    const { tokens } = await consoleSignIn()
    // Dex v2: base64url(protobuf{1: user ID, 2: connector ID}).
    const expected = Buffer.concat([
      Buffer.from([0x0a, 7]),
      Buffer.from('u-admin'),
      Buffer.from([0x12, 5]),
      Buffer.from('local'),
    ])
    expect(claims(tokens.id_token!).sub).toBe(expected.toString('base64url'))
  })

  test('the browser may read discovery and post to the token endpoint from the site', async () => {
    const origin = { Origin: 'https://app.example.test' }
    const discovery = await fetch(`${idp.issuer}/.well-known/openid-configuration`, {
      headers: origin,
    })
    expect(discovery.headers.get('access-control-allow-origin')).toBe('https://app.example.test')
    const preflight = await fetch(`${idp.issuer}/token`, {
      method: 'OPTIONS',
      headers: {
        ...origin,
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'content-type',
      },
    })
    expect(preflight.status).toBe(204)
    expect(preflight.headers.get('access-control-allow-methods')).toContain('POST')
    expect(preflight.headers.get('access-control-allow-headers')).toBe('content-type')
    const token = await post(
      `${idp.issuer}/token`,
      { grant_type: 'authorization_code', client_id: 'platform-console', code: 'x' },
      origin
    )
    expect(token.response.headers.get('access-control-allow-origin')).toBe(
      'https://app.example.test'
    )
    const elsewhere = await fetch(`${idp.issuer}/keys`, {
      headers: { Origin: 'https://evil.example' },
    })
    expect(elsewhere.headers.get('access-control-allow-origin')).toBeNull()
  })
})

describe('the authorization request is checked', () => {
  const auth = (params: Record<string, string>) =>
    visit(
      `${idp.issuer}/auth?${new URLSearchParams({
        client_id: 'platform-console',
        redirect_uri: 'https://app.example.test/',
        response_type: 'code',
        scope: 'openid email',
        code_challenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
        code_challenge_method: 'S256',
        state: 's',
        ...params,
      })}`
    )

  test('an unknown client or an unregistered address is shown an error, not redirected', async () => {
    for (const params of [
      { client_id: 'nobody' },
      { redirect_uri: 'https://evil.example/' },
    ] as Record<string, string>[]) {
      const { response, html } = await auth(params)
      expect(response.status).toBe(400)
      expect(html).toContain('Bad Request')
    }
  })

  test('the rest go back to the application with an error', async () => {
    const cases: [Record<string, string>, string][] = [
      [{ response_type: 'token' }, 'unsupported_response_type'],
      [{ scope: 'email' }, 'invalid_scope'],
      [{ code_challenge_method: 'plain' }, 'invalid_request'],
      [{ code_challenge: '' }, 'invalid_request'],
    ]
    for (const [params, error] of cases) {
      const { response, location } = await auth(params)
      expect(response.status).toBe(303)
      expect(new URL(location).searchParams.get('error')).toBe(error)
      expect(new URL(location).searchParams.get('state')).toBe('s')
    }
  })

  test('a wrong password shows the form again, with what was typed', async () => {
    const first = await auth({})
    const form = await visit(new URL(first.location, idp.issuer).href)
    expect(form.html).toContain('id="login"')
    const again = await post(new URL(first.location, idp.issuer).href, {
      login: 'Admin@Example.test',
      password: 'nope',
    })
    expect(again.response.status).toBe(200)
    expect(again.html).toContain('id="login-error"')
    expect(again.html).toContain('value="Admin@Example.test"')
  })

  test('a code is used once, by its client, with its verifier and redirect address', async () => {
    const config = await discover()
    const verifier = oidc.randomPKCECodeVerifier()
    const address = oidc.buildAuthorizationUrl(config, {
      redirect_uri: 'https://app.example.test/',
      scope: 'openid email',
      code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
      code_challenge_method: 'S256',
    })
    const code = new URL((await passwordSignIn(address.href)).location).searchParams.get('code')!
    const exchange = (fields: Record<string, string>) =>
      post(`${idp.issuer}/token`, {
        grant_type: 'authorization_code',
        client_id: 'platform-console',
        code,
        code_verifier: verifier,
        redirect_uri: 'https://app.example.test/',
        ...fields,
      })
    expect(JSON.parse((await exchange({ code_verifier: 'wrong'.repeat(10) })).html).error).toBe(
      'invalid_grant'
    )
    // The failed attempt spent it.
    expect(JSON.parse((await exchange({})).html).error).toBe('invalid_grant')
  })
})

test('a hash that is not bcrypt fails the sign-in, and nothing else', async () => {
  await idp.storage
    .sql`INSERT INTO passwords (email, hash, user_id) VALUES ('plain@example.com', 'hunter2', 'u-plain')`
  const first = await visit(
    `${idp.issuer}/auth?client_id=platform-console&redirect_uri=https%3A%2F%2Fapp.example.test%2F&response_type=code&scope=openid&code_challenge=x&code_challenge_method=S256`
  )
  const again = await post(new URL(first.location, idp.issuer).href, {
    login: 'plain@example.com',
    password: 'hunter2',
  })
  expect(again.response.status).toBe(200)
  expect(again.html).toContain('id="login-error"')
})

describe('what an administrator manages in storage is seen at once', () => {
  test('an account made with pgcrypto, and an application with a secret', async () => {
    // pgcrypto's crypt(…, gen_salt('bf')) writes $2a$ hashes.
    const pgcrypto = HASH.replace(/^\$2b\$/, '$2a$')
    await idp.storage.sql`INSERT INTO passwords (email, hash, username, user_id, email_verified)
                          VALUES ('alice@example.com', ${pgcrypto}, 'alice', 'u-alice', NULL)`
    await idp.storage.sql`INSERT INTO clients (id, secret, name, public, redirect_uris)
                          VALUES ('reports', 's3cret', 'Reports', 0, '["https://reports.example/cb"]')`
    const config = await oidc.discovery(new URL(idp.issuer), 'reports', 's3cret', undefined, {
      execute: [oidc.allowInsecureRequests],
    })
    const verifier = oidc.randomPKCECodeVerifier()
    const address = oidc.buildAuthorizationUrl(config, {
      redirect_uri: 'https://reports.example/cb',
      scope: 'openid email profile',
      code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
      code_challenge_method: 'S256',
      nonce: 'n-1',
    })
    const back = await passwordSignIn(address.href, 'Alice@Example.com')
    const tokens = await oidc.authorizationCodeGrant(config, new URL(back.location), {
      pkceCodeVerifier: verifier,
      expectedNonce: 'n-1',
    })
    expect(claims(tokens.id_token!)).toMatchObject({
      email: 'alice@example.com',
      email_verified: true,
      name: 'alice',
      preferred_username: 'alice',
      nonce: 'n-1',
      aud: 'reports',
    })
    const wrong = await post(
      `${idp.issuer}/token`,
      { grant_type: 'authorization_code', code: 'x' },
      {
        Authorization: `Basic ${btoa('reports:nope')}`,
      }
    )
    expect(wrong.response.status).toBe(401)
    expect(JSON.parse(wrong.html).error).toBe('invalid_client')
  })
})

/**
 * An upstream OpenID Connect provider: the person signs in there, and the email it vouches
 * for is the one in the token the platform receives.
 *
 * Two providers are used: another platform issuer, playing a company's sign-in, and a
 * stand-in that answers as a provider would, remembers what it was asked, and signs its ID
 * token with a key it may or may not publish. The first shows that the platform and a real
 * provider understand each other; the second shows how the platform proves itself to one,
 * and what it does with an ID token it cannot believe.
 */
import { afterAll, describe, expect, test } from 'bun:test'
import { SignJWT, exportJWK, generateKeyPair } from 'jose'
import { parseConfig } from '../src/config/parse.ts'
import { answer, claims, HASH, PASSWORD, post, shown, start, visit } from './helpers.ts'

const VERIFIER = 'a-verifier-of-forty-three-characters-or-more-0123'
const CHALLENGE = Buffer.from(
  await crypto.subtle.digest('SHA-256', new TextEncoder().encode(VERIFIER))
).toString('base64url')

/** The application asks the issuer to sign a person in. */
const authorize = (issuer: string) =>
  `${issuer}/auth?${new URLSearchParams({
    client_id: 'platform-console',
    redirect_uri: 'https://app.example.test/',
    response_type: 'code',
    scope: 'openid email',
    code_challenge: CHALLENGE,
    code_challenge_method: 'S256',
  })}`

/** The platform's own code, exchanged for its tokens. */
const exchange = async (issuer: string, code: string) =>
  JSON.parse(
    (
      await post(`${issuer}/token`, {
        grant_type: 'authorization_code',
        client_id: 'platform-console',
        code,
        code_verifier: VERIFIER,
        redirect_uri: 'https://app.example.test/',
      })
    ).html
  ) as Record<string, string | undefined>

/** The client and secret of an HTTP Basic header. */
const basic = (header: string) =>
  /^basic /i.test(header) ? Buffer.from(header.slice(6).trim(), 'base64').toString() : ''

/** A provider that answers as an upstream one would, and remembers what it was asked. */
async function provider(
  options: { methods?: string[]; published?: boolean; wrongNonce?: boolean } = {}
) {
  const { privateKey, publicKey } = await generateKeyPair('RS256', { extractable: true })
  const jwk = await exportJWK(publicKey)
  const nonces = new Map<string, string>()
  const asked: { authorization: string | null; body: URLSearchParams }[] = []
  let issuer = ''
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      const url = new URL(request.url)
      if (url.pathname === '/.well-known/openid-configuration')
        return Response.json({
          issuer,
          authorization_endpoint: `${issuer}/auth`,
          token_endpoint: `${issuer}/token`,
          jwks_uri: `${issuer}/keys`,
          response_types_supported: ['code'],
          id_token_signing_alg_values_supported: ['RS256'],
          token_endpoint_auth_methods_supported: options.methods ?? ['client_secret_basic'],
        })
      if (url.pathname === '/keys') return Response.json({ keys: options.published ? [jwk] : [] })
      if (url.pathname === '/auth') {
        // The person is sent here: a code comes back, and the state with it.
        const code = 'the-code'
        nonces.set(code, url.searchParams.get('nonce') ?? '')
        const back = new URL(url.searchParams.get('redirect_uri') ?? '')
        back.searchParams.set('code', code)
        back.searchParams.set('state', url.searchParams.get('state') ?? '')
        return Response.redirect(back.href, 302)
      }
      if (url.pathname === '/token') {
        const body = new URLSearchParams(await request.text())
        const authorization = request.headers.get('authorization')
        asked.push({ authorization, body })
        // A client that authenticates with the header is not in the body.
        const client = body.get('client_id') ?? basic(authorization ?? '').split(':')[0] ?? ''
        const idToken = await new SignJWT({
          iss: issuer,
          sub: 'u-carol',
          aud: client,
          nonce: options.wrongNonce
            ? 'the-nonce-of-another-sign-in'
            : (nonces.get(body.get('code') ?? '') ?? ''),
          email: 'carol@corp.example',
          email_verified: true,
        })
          .setProtectedHeader({ alg: 'RS256' })
          .setIssuedAt()
          .setExpirationTime('5m')
          .sign(privateKey)
        return Response.json({
          access_token: 'the-access-token',
          token_type: 'Bearer',
          id_token: idToken,
        })
      }
      return new Response('Not found', { status: 404 })
    },
  })
  issuer = `http://127.0.0.1:${server.port}`
  return { issuer, asked, stop: () => server.stop(true) }
}

/** The issuer, with one way to sign in: the provider. */
const withProvider = (upstream: { issuer: string }, config: Record<string, unknown> = {}) =>
  start({
    enablePasswordDB: false,
    connectors: [
      {
        type: 'oidc',
        id: 'corp',
        name: 'Corp',
        config: { issuer: upstream.issuer, clientID: 'client', insecureAllowHttp: true, ...config },
      },
    ],
  })

// The company: another platform issuer, playing a company's sign-in.
const company = await start({
  staticPasswords: [
    { email: 'carol@corp.example', hash: HASH, username: 'carol', userID: 'u-carol' },
  ],
})
// Connector settings read the environment, as Dex's did.
process.env.AUTH_TEST_UPSTREAM_SECRET = 'upstream-secret'
const idp = await start({
  connectors: [
    {
      type: 'oidc',
      id: 'corporate',
      name: 'Corporate SSO',
      config: {
        issuer: company.issuer,
        clientID: 'platform',
        clientSecret: '$AUTH_TEST_UPSTREAM_SECRET',
        insecureAllowHttp: true,
      },
    },
  ],
})
await company.storage.sql`INSERT INTO clients (id, secret, name, redirect_uris)
  VALUES ('platform', 'upstream-secret', 'platform', ${JSON.stringify([`${idp.issuer}/callback`])})`
/** A provider written into storage, as an administrator may write one. */
const stored = (id: string, config: Record<string, unknown>) =>
  idp.storage.sql`INSERT INTO connectors (id, type, name, config)
    VALUES (${id}, 'oidc', ${id}, ${JSON.stringify({ issuer: company.issuer, clientID: 'platform', insecureAllowHttp: true, ...config })})
    ON CONFLICT (id) DO UPDATE SET config = excluded.config`

// The stand-in provider, and the issuer that signs in with it.
const stand = await provider({ published: true })
const platform = await withProvider(stand, { clientSecret: 'the-secret' })
afterAll(() => {
  idp.stop()
  company.stop()
  platform.stop()
  stand.stop()
})

/** From the platform's sign-in to the issuer's callback, through the company's password form. */
async function signInCompany(connector: string, email = 'carol@corp.example') {
  // The choice of how to sign in is the client's own page: the issuer says what is on it.
  const { state } = await shown(idp.issuer, authorize(idp.issuer))
  const choices = (state as { choices: { id: string; url: string }[] }).choices
  const href = choices.find((c) => c.id === connector)!.url
  const away = await visit(href)
  const there = new URL(away.location)
  expect(there.origin + there.pathname).toBe(`${company.issuer}/auth`)
  expect(there.searchParams.get('code_challenge_method')).toBe('S256')
  expect(there.searchParams.get('nonce')).toBeTruthy()
  // The company's own page asks for the password.
  const local = await visit(there.href)
  const form = await shown(company.issuer, local.location)
  const signedIn = await answer((form.state as { action: string }).action, {
    login: email,
    password: PASSWORD,
  })
  expect(signedIn.result.redirect!.startsWith(`${idp.issuer}/callback?`)).toBe(true)
  return visit(signedIn.result.redirect!)
}

/** From the platform's sign-in to the provider's answer, and the platform's own. */
async function signInProvider(issuer: string) {
  const first = await visit(authorize(issuer))
  // The platform sends the person to the provider.
  const away = await visit(new URL(first.location, issuer).href)
  expect(away.response.status).toBe(303)
  // The provider sends them back with a code.
  const back = await visit(away.location)
  expect(back.response.status).toBe(302)
  return visit(back.location)
}

describe('an upstream provider', () => {
  test('vouches for the email in the platform token', async () => {
    const { state } = await shown(idp.issuer, authorize(idp.issuer))
    expect(state?.page).toBe('choose')
    const names = (state as { choices: { name: string }[] }).choices.map((c) => c.name)
    expect(names).toContain('Corporate SSO')
    expect(names).toContain('Email')
    const back = await signInCompany('corporate')
    expect(back.response.status).toBe(303)
    const code = new URL(back.location).searchParams.get('code')!
    const tokens = await exchange(idp.issuer, code)
    expect(tokens.error).toBeUndefined()
    expect(claims(tokens.access_token!)).toMatchObject({
      iss: idp.issuer,
      email: 'carol@corp.example',
      email_verified: true,
    })
  })

  test('a provider that refuses the client secret is an error page, not a token', async () => {
    await stored('wrong', { clientSecret: 'nope' })
    const back = await signInCompany('wrong')
    expect(back.response.status).toBe(303)
    const said = new URL(back.location).searchParams.get('error_description') ?? ''
    expect(said).toContain('The sign-in with wrong failed')
    expect(said).toContain('401 invalid_client')
  })

  test('an address the provider has not verified is refused, unless told otherwise', async () => {
    await company.storage.sql`INSERT INTO passwords (email, hash, username, user_id, email_verified)
      VALUES ('dave@corp.example', ${HASH}, 'dave', 'u-dave', 0)`
    await stored('stored', { clientSecret: 'upstream-secret' })
    const refused = await signInCompany('stored', 'dave@corp.example')
    expect(refused.response.status).toBe(303)
    expect(new URL(refused.location).searchParams.get('error_description')).toContain(
      'has not verified the address dave@corp.example'
    )
    await stored('stored', { clientSecret: 'upstream-secret', insecureSkipEmailVerified: true })
    const allowed = await signInCompany('stored', 'dave@corp.example')
    expect(allowed.response.status).toBe(303)
  })

  test('a stored provider with a setting the issuer would not honour is not used', async () => {
    await stored('restricted', { clientSecret: 'upstream-secret', hostedDomains: ['corp.example'] })
    const { state } = await shown(idp.issuer, authorize(idp.issuer))
    const choices = (state as { choices: { id: string; url: string }[] }).choices
    const href = choices.find((c) => c.id === 'restricted')!.url
    const page = await visit(href)
    expect(page.response.status).toBe(303)
    expect(new URL(page.location).searchParams.get('error_description')).toContain(
      'restricted is not configured correctly'
    )
  })

  test('a forged answer at the callback goes nowhere', async () => {
    const page = await visit(`${idp.issuer}/callback?state=forged&code=x`)
    expect(page.response.status).toBe(303)
    const { state } = await shown(idp.issuer, page.location)
    expect(state).toMatchObject({ page: 'error', status: 400 })
  })
})

describe('the platform proves itself to a provider', () => {
  test('is given the secret in the body, when it says it takes it there', async () => {
    const post = await provider({ methods: ['client_secret_post'], published: true })
    const other = await withProvider(post, { clientSecret: 'the-secret' })
    try {
      const done = await signInProvider(other.issuer)
      expect(done.response.status).toBe(303)
      const [ask] = post.asked
      expect(ask!.authorization).toBeNull()
      expect(ask!.body.get('client_id')).toBe('client')
      expect(ask!.body.get('client_secret')).toBe('the-secret')
    } finally {
      other.stop()
      post.stop()
    }
  })

  test('is given the secret in the header, when it says it takes it there', async () => {
    const done = await signInProvider(platform.issuer)
    expect(done.response.status).toBe(303)
    const [ask] = stand.asked
    expect(ask!.body.get('client_secret')).toBeNull()
    expect(ask!.authorization).toStartWith('Basic ')
    expect(decodeURIComponent(basic(ask!.authorization ?? ''))).toBe('client:the-secret')
  })

  test('a public client is given no secret at all', async () => {
    const open = await provider({ methods: ['none'], published: true })
    const other = await withProvider(open)
    try {
      const done = await signInProvider(other.issuer)
      expect(done.response.status).toBe(303)
      const [ask] = open.asked
      expect(ask!.authorization).toBeNull()
      expect(ask!.body.get('client_id')).toBe('client')
      expect(ask!.body.get('client_secret')).toBeNull()
      // The person is who the provider's ID token says they are.
      const code = new URL(done.location).searchParams.get('code')!
      const answer = await exchange(other.issuer, code)
      expect(claims(answer.access_token!)).toMatchObject({ email: 'carol@corp.example' })
    } finally {
      other.stop()
      open.stop()
    }
  })

  test('an ID token it cannot verify is refused', async () => {
    const hidden = await provider({ published: false })
    const other = await withProvider(hidden, { clientSecret: 'the-secret' })
    try {
      const done = await signInProvider(other.issuer)
      expect(done.response.status).toBe(303)
      expect(new URL(done.location).searchParams.get('error_description')).toContain(
        'The sign-in with Corp failed'
      )
    } finally {
      other.stop()
      hidden.stop()
    }
  })

  test('an ID token of another sign-in is refused', async () => {
    const other0 = await provider({ published: true, wrongNonce: true })
    const other = await withProvider(other0, { clientSecret: 'the-secret' })
    try {
      const done = await signInProvider(other.issuer)
      expect(done.response.status).toBe(303)
      expect(new URL(done.location).searchParams.get('error_description')).toContain(
        'The sign-in with Corp failed'
      )
    } finally {
      other.stop()
      other0.stop()
    }
  })

  test('a provider that is not on TLS is refused, unless the connector says so', () => {
    const withConnector = (config: Record<string, unknown>) =>
      parseConfig(
        {
          issuer: 'https://idp.example.test',
          frontend: { site: 'https://app.example.test' },
          connectors: [{ type: 'oidc', id: 'corp', name: 'Corp', config }],
        },
        () => undefined
      )
    const plain = { issuer: 'http://login.example.test', clientID: 'client' }
    // The keys that sign its ID tokens would be read over a network that could change them.
    expect(() => withConnector(plain)).toThrow(/insecureAllowHttp/)
    expect(() => withConnector({ ...plain, insecureAllowHttp: true })).not.toThrow()
    // A provider on TLS needs nothing said.
    expect(() =>
      withConnector({ issuer: 'https://login.example.test', clientID: 'client' })
    ).not.toThrow()
    // And a setting that is not honoured is not set.
    expect(() => withConnector({ ...plain, insecureAllowHttp: 'yes' })).toThrow(
      /insecureAllowHttp must be true or false/
    )
  })
})

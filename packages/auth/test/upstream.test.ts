/**
 * An upstream OpenID Connect provider: here another platform issuer, playing a company's sign-in. The
 * person picks it, signs in there, and comes back through /callback; the email the upstream
 * vouches for is the one in the token the platform receives.
 */
import { afterAll, describe, expect, test } from 'bun:test'
import { action, claims, HASH, PASSWORD, post, start, visit } from './helpers.ts'

const upstream = await start({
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
        issuer: upstream.issuer,
        clientID: 'platform',
        clientSecret: '$AUTH_TEST_UPSTREAM_SECRET',
      },
    },
  ],
})
await upstream.storage.sql`INSERT INTO clients (id, secret, name, redirect_uris)
  VALUES ('platform', 'upstream-secret', 'platform', ${JSON.stringify([`${idp.issuer}/callback`])})`
const stored = (id: string, config: Record<string, unknown>) =>
  idp.storage.sql`INSERT INTO connectors (id, type, name, config)
    VALUES (${id}, 'oidc', ${id}, ${JSON.stringify({ issuer: upstream.issuer, clientID: 'platform', ...config })})
    ON CONFLICT (id) DO UPDATE SET config = excluded.config`
afterAll(() => {
  idp.stop()
  upstream.stop()
})

const VERIFIER = 'a-verifier-of-forty-three-characters-or-more-0123'
const CHALLENGE = Buffer.from(
  await crypto.subtle.digest('SHA-256', new TextEncoder().encode(VERIFIER))
).toString('base64url')
const authorize = () =>
  `${idp.issuer}/auth?${new URLSearchParams({
    client_id: 'platform-console',
    redirect_uri: 'https://app.example.test/',
    response_type: 'code',
    scope: 'openid email',
    code_challenge: CHALLENGE,
    code_challenge_method: 'S256',
  })}`

/** From the platform's sign-in to the issuer's callback, through the upstream's password form. */
async function signInUpstream(connector: string, email = 'carol@corp.example') {
  const choice = await visit(authorize())
  expect(choice.response.status).toBe(200)
  const href = new RegExp(`href="([^"]*/auth/${connector}\\?[^"]*)"`).exec(choice.html)![1]!
  const away = await visit(new URL(href.replace(/&amp;/g, '&'), idp.issuer).href)
  const there = new URL(away.location)
  expect(there.origin + there.pathname).toBe(`${upstream.issuer}/auth`)
  expect(there.searchParams.get('code_challenge_method')).toBe('S256')
  expect(there.searchParams.get('nonce')).toBeTruthy()
  const local = await visit(there.href)
  const form = await visit(new URL(local.location, upstream.issuer).href)
  const signedIn = await post(action(form.html, upstream.issuer), {
    login: email,
    password: PASSWORD,
  })
  expect(signedIn.location.startsWith(`${idp.issuer}/callback?`)).toBe(true)
  return visit(signedIn.location)
}

describe('an upstream OIDC provider', () => {
  test('vouches for the email in the platform token', async () => {
    const choice = await visit(authorize())
    expect(choice.html).toContain('Continue with Corporate SSO')
    expect(choice.html).toContain('Continue with Email')
    const back = await signInUpstream('corporate')
    expect(back.response.status).toBe(303)
    const code = new URL(back.location).searchParams.get('code')!
    const tokens = JSON.parse(
      (
        await post(`${idp.issuer}/token`, {
          grant_type: 'authorization_code',
          client_id: 'platform-console',
          code,
          redirect_uri: 'https://app.example.test/',
          code_verifier: VERIFIER,
        })
      ).html
    )
    expect(tokens.error).toBeUndefined()
    expect(claims(tokens.access_token)).toMatchObject({
      iss: idp.issuer,
      email: 'carol@corp.example',
      email_verified: true,
    })
  })

  test('a provider that refuses the client secret is an error page, not a token', async () => {
    await stored('wrong', { clientSecret: 'nope' })
    const back = await signInUpstream('wrong')
    expect(back.response.status).toBe(502)
    expect(back.html).toContain('The sign-in with wrong failed')
    expect(back.html).toContain('401 invalid_client')
  })

  test('an address the provider has not verified is refused, unless told otherwise', async () => {
    await upstream.storage
      .sql`INSERT INTO passwords (email, hash, username, user_id, email_verified)
      VALUES ('dave@corp.example', ${HASH}, 'dave', 'u-dave', 0)`
    await stored('stored', { clientSecret: 'upstream-secret' })
    const refused = await signInUpstream('stored', 'dave@corp.example')
    expect(refused.response.status).toBe(502)
    expect(refused.html).toContain('has not verified the address dave@corp.example')
    await stored('stored', { clientSecret: 'upstream-secret', insecureSkipEmailVerified: true })
    const allowed = await signInUpstream('stored', 'dave@corp.example')
    expect(allowed.response.status).toBe(303)
  })

  test('a stored provider with a setting the issuer would not honour is not used', async () => {
    await stored('restricted', { clientSecret: 'upstream-secret', hostedDomains: ['corp.example'] })
    const choice = await visit(authorize())
    const href = /href="([^"]*\/auth\/restricted\?[^"]*)"/.exec(choice.html)![1]!
    const page = await visit(new URL(href.replace(/&amp;/g, '&'), idp.issuer).href)
    expect(page.response.status).toBe(500)
    expect(page.html).toContain('restricted is not configured correctly')
    expect(page.location).toBe('')
  })

  test('a forged answer at the callback goes nowhere', async () => {
    const page = await visit(`${idp.issuer}/callback?state=forged&code=x`)
    expect(page.response.status).toBe(400)
  })
})

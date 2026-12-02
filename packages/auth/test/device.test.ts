/**
 * psql signs in the way libpq 18 does it (src/interfaces/libpq-oauth/oauth-curl.c): discovery,
 * whose issuer must equal oauth_issuer; a device authorization request with the client ID and,
 * as PostgreSQL's server advertises scope="" for the platform, no scope; then the token
 * endpoint, polled until it answers with an access token. Every answer must be JSON, and the
 * token is what PostgreSQL's validator reads.
 */
import { afterAll, describe, expect, test } from 'bun:test'
import { action, claims, PASSWORD, post, start, visit } from './helpers.ts'

const DEVICE = 'urn:ietf:params:oauth:grant-type:device_code'
const idp = await start({
  staticClients: [
    { id: 'platform-psql', name: 'psql', public: true, redirectURIs: ['/device/callback'] },
    { id: 'tool', name: 'A tool', secret: 'tool-secret' },
  ],
})
afterAll(() => idp.stop())

/** What libpq parses, and how strictly. */
async function libpqJSON(response: Response) {
  expect(response.headers.get('content-type')?.toLowerCase().startsWith('application/json')).toBe(
    true
  )
  return (await response.json()) as Record<string, unknown>
}

async function authorizeDevice(
  fields: Record<string, string>,
  headers: Record<string, string> = {}
) {
  const discovery = await libpqJSON(await fetch(`${idp.issuer}/.well-known/openid-configuration`))
  expect(discovery.issuer).toBe(idp.issuer)
  expect(typeof discovery.token_endpoint).toBe('string')
  const { response, html } = await post(
    discovery.device_authorization_endpoint as string,
    fields,
    headers
  )
  expect(response.status).toBe(200)
  const authz = JSON.parse(html)
  for (const field of ['device_code', 'user_code', 'verification_uri'])
    expect(typeof authz[field]).toBe('string')
  for (const field of ['expires_in', 'interval']) expect(typeof authz[field]).toBe('number')
  return { authz, tokenEndpoint: discovery.token_endpoint as string }
}

/** The person, in a browser: types the code, signs in, and is told the device is signed in. */
async function approve(verificationURI: string, userCode: string, email = 'admin@example.test') {
  const page = await visit(verificationURI)
  expect(page.html).toContain('name="user_code"')
  const chosen = await post(action(page.html, verificationURI), { user_code: userCode })
  expect(chosen.response.status).toBe(303)
  const form = await visit(new URL(chosen.location, idp.issuer).href)
  return post(action(form.html, idp.issuer), { login: email, password: PASSWORD })
}

describe('psql signs in with the device flow', () => {
  test('from the code to the token, with no scope asked for', async () => {
    const { authz, tokenEndpoint } = await authorizeDevice({ client_id: 'platform-psql' })
    expect(authz.user_code).toMatch(/^[BCDFGHJKLMNPQRSTVWXZ]{4}-[BCDFGHJKLMNPQRSTVWXZ]{4}$/)
    expect(authz.verification_uri).toBe(`${idp.issuer}/device`)
    const poll = () =>
      post(tokenEndpoint, {
        device_code: authz.device_code,
        grant_type: DEVICE,
        client_id: 'platform-psql',
      })

    const pending = await poll()
    expect(pending.response.status).toBe(400)
    expect(JSON.parse(pending.html).error).toBe('authorization_pending')

    // Typed as people type it: lower case, without the dash.
    const done = await approve(
      authz.verification_uri,
      authz.user_code.replace('-', '').toLowerCase()
    )
    expect(done.response.status).toBe(200)
    expect(done.html).toContain('psql is signed in')

    const answer = await poll()
    expect(answer.response.status).toBe(200)
    expect(answer.response.headers.get('content-type')).toStartWith('application/json')
    const token = JSON.parse(answer.html)
    expect(typeof token.access_token).toBe('string')
    expect(typeof token.token_type).toBe('string')
    expect(claims(token.access_token as string)).toMatchObject({
      iss: idp.issuer,
      aud: 'platform-psql',
      email: 'admin@example.test',
      email_verified: true,
      scope: 'openid email',
    })
    // The device code is spent.
    expect(JSON.parse((await poll()).html).error).toBe('invalid_grant')
  })

  test('verification_uri_complete fills the code in', async () => {
    const { authz } = await authorizeDevice({ client_id: 'platform-psql' })
    const page = await visit(authz.verification_uri_complete)
    expect(page.html).toContain(`value="${authz.user_code}"`)
  })

  test('a wrong code is refused on the page', async () => {
    const page = await post(`${idp.issuer}/device`, { user_code: 'BBBB-BBBB' })
    expect(page.response.status).toBe(200)
    expect(page.html).toContain('id="login-error"')
  })

  test('a client with a secret authenticates with HTTP Basic, as libpq does with oauth_client_secret', async () => {
    const basic = { Authorization: `Basic ${btoa('tool:tool-secret')}` }
    const { authz, tokenEndpoint } = await authorizeDevice({ scope: 'openid email profile' }, basic)
    await approve(authz.verification_uri, authz.user_code)
    const answer = await post(
      tokenEndpoint,
      { device_code: authz.device_code, grant_type: DEVICE },
      basic
    )
    expect(claims(JSON.parse(answer.html).access_token)).toMatchObject({
      aud: 'tool',
      name: 'admin',
    })
    const refused = await post(
      `${idp.issuer}/device/code`,
      {},
      { Authorization: `Basic ${btoa('tool:wrong')}` }
    )
    expect(refused.response.status).toBe(401)
    expect(JSON.parse(refused.html).error).toBe('invalid_client')
  })
})

test('an expired device code says so', async () => {
  const short = await start({ expiry: { deviceRequests: '1s' } })
  try {
    const { html } = await post(`${short.issuer}/device/code`, { client_id: 'platform-psql' })
    const authz = JSON.parse(html)
    await Bun.sleep(1100)
    const answer = await post(`${short.issuer}/token`, {
      device_code: authz.device_code,
      grant_type: DEVICE,
      client_id: 'platform-psql',
    })
    expect(JSON.parse(answer.html).error).toBe('expired_token')
    const page = await post(`${short.issuer}/device`, { user_code: authz.user_code })
    expect(page.html).toContain('id="login-error"')
  } finally {
    short.stop()
  }
})

/**
 * The refresh token: what the interface keeps, so that the token is renewed without the
 * person's connector being asked again, and the reader stays signed in while they work.
 *
 * The interface asks for it the way openid-client does it (packages/ui/src/session/signin.ts):
 * the refresh token grant at the token endpoint, with the public client it signed in with.
 */
import { afterAll, describe, expect, test } from 'bun:test'
import * as oidc from 'openid-client'
import { claims, passwordSignIn, post, start } from './helpers.ts'

const idp = await start()
afterAll(() => idp.stop())

/** The sign-in the interface does, and the tokens it gets. */
async function signIn(issuer = idp, email = 'admin@example.test') {
  const config = await oidc.discovery(
    new URL(issuer.issuer),
    'platform-console',
    undefined,
    oidc.None(),
    {
      execute: [oidc.allowInsecureRequests],
    }
  )
  const verifier = oidc.randomPKCECodeVerifier()
  const state = oidc.randomState()
  const address = oidc.buildAuthorizationUrl(config, {
    redirect_uri: 'https://app.example.test/',
    scope: 'openid email',
    code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
    code_challenge_method: 'S256',
    state,
  })
  const back = await passwordSignIn(address.href, email)
  expect(back.response.status).toBe(303)
  const tokens = await oidc.authorizationCodeGrant(config, new URL(back.location), {
    pkceCodeVerifier: verifier,
    expectedState: state,
  })
  return { config, tokens }
}

/** The refresh grant, as the token endpoint answers it. */
const grant = (issuer: string, refresh: string, client = 'platform-console') =>
  post(`${issuer}/token`, {
    grant_type: 'refresh_token',
    refresh_token: refresh,
    client_id: client,
  })

describe('the refresh token', () => {
  test('comes with the token, and renews it', async () => {
    const { config, tokens } = await signIn()
    expect(tokens.refresh_token).toBeTruthy()
    const renewed = await oidc.refreshTokenGrant(config, tokens.refresh_token!)
    const token = [renewed.access_token, renewed.id_token].find((t) => t?.split('.').length === 3)!
    // The same person, and a token that is good for as long as the first one was.
    expect(claims(token)).toMatchObject({
      iss: idp.issuer,
      aud: 'platform-console',
      email: 'admin@example.test',
    })
    expect(claims(token).exp - claims(token).iat).toBe(24 * 3600)
    // A new one, so that the old one is good once.
    expect(renewed.refresh_token).toBeTruthy()
    expect(renewed.refresh_token).not.toBe(tokens.refresh_token)
  })

  test('is good once: a second use ends the chain it belongs to', async () => {
    const { tokens } = await signIn()
    const other = await signIn()
    const renewed = JSON.parse((await grant(idp.issuer, tokens.refresh_token!)).html)
    expect(renewed.access_token).toBeTruthy()
    // The token was used already: it was copied, so the person signs in again.
    const again = JSON.parse((await grant(idp.issuer, tokens.refresh_token!)).html)
    expect(again.error).toBe('invalid_grant')
    // Every token of that chain ends with it.
    const successor = JSON.parse((await grant(idp.issuer, renewed.refresh_token)).html)
    expect(successor.error).toBe('invalid_grant')
    // The other sign-in is another chain: it is untouched.
    const elsewhere = JSON.parse((await grant(idp.issuer, other.tokens.refresh_token!)).html)
    expect(elsewhere.access_token).toBeTruthy()
  })

  test('is of the client it was given to', async () => {
    const { tokens } = await signIn()
    const other = JSON.parse((await grant(idp.issuer, tokens.refresh_token!, 'platform-psql')).html)
    expect(other.error).toBe('invalid_grant')
  })

  test('ends when it says it ends', async () => {
    const brief = await start({ expiry: { refreshTokens: '1s' } })
    try {
      const { tokens } = await signIn(brief)
      expect(tokens.refresh_token).toBeTruthy()
      await Bun.sleep(1100)
      const answer = JSON.parse((await grant(brief.issuer, tokens.refresh_token!)).html)
      expect(answer.error).toBe('invalid_grant')
    } finally {
      brief.stop()
    }
  })

  test('is not given to a device, whose token is a login of its own', async () => {
    const authz = JSON.parse(
      (await post(`${idp.issuer}/device/code`, { client_id: 'platform-psql' })).html
    )
    const answer = JSON.parse(
      (
        await post(`${idp.issuer}/token`, {
          device_code: authz.device_code,
          grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
          client_id: 'platform-psql',
        })
      ).html
    )
    // The person has not signed in yet: the device is waiting for them.
    expect(answer.error).toBe('authorization_pending')
  })
})

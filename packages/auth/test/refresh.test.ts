/**
 * The refresh token: what the interface keeps, so that the token is renewed without the
 * person's connector being asked again, and the reader stays signed in while they work.
 *
 * The interface asks for it the way openid-client does it (packages/ui/src/session/signin.ts):
 * the refresh token grant at the token endpoint, with the public client it signed in with.
 */
import { afterAll, describe, expect, test } from 'bun:test'
import * as oidc from 'openid-client'
import { claims, post, signIn, start } from './helpers.ts'

const idp = await start()
afterAll(() => idp.stop())

/** The refresh grant, as the token endpoint answers it. */
const grant = (issuer: string, refresh: string, client = 'platform-console') =>
  post(`${issuer}/token`, {
    grant_type: 'refresh_token',
    refresh_token: refresh,
    client_id: client,
  })

describe('the refresh token', () => {
  test('comes with the token, and renews it', async () => {
    const { config, tokens } = await signIn(idp.issuer)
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
    const { tokens } = await signIn(idp.issuer)
    const other = await signIn(idp.issuer)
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

  test('is good once, though it is used twice at the same time', async () => {
    const { tokens } = await signIn(idp.issuer)
    // Two uses of one token, at once: the first is answered, and the second finds the token
    // used, though it may have read it as unused.
    const both = await Promise.all([
      grant(idp.issuer, tokens.refresh_token!),
      grant(idp.issuer, tokens.refresh_token!),
    ])
    const answered = both.map((one) => JSON.parse(one.html))
    expect(answered.filter((one) => one.access_token)).toHaveLength(1)
    expect(answered.filter((one) => one.error === 'invalid_grant')).toHaveLength(1)
    // The chain ends with the copy, the new token of the answered use included.
    const successor = answered.find((one) => one.refresh_token)
    expect(JSON.parse((await grant(idp.issuer, successor.refresh_token)).html).error).toBe(
      'invalid_grant'
    )
  })

  test('is of the client it was given to', async () => {
    const { tokens } = await signIn(idp.issuer)
    const other = JSON.parse((await grant(idp.issuer, tokens.refresh_token!, 'platform-psql')).html)
    expect(other.error).toBe('invalid_grant')
  })

  test('ends when it says it ends', async () => {
    const brief = await start({ expiry: { refreshTokens: '1s' } })
    try {
      const { tokens } = await signIn(brief.issuer)
      expect(tokens.refresh_token).toBeTruthy()
      await Bun.sleep(1100)
      const answer = JSON.parse((await grant(brief.issuer, tokens.refresh_token!)).html)
      expect(answer.error).toBe('invalid_grant')
    } finally {
      brief.stop()
    }
  })
})

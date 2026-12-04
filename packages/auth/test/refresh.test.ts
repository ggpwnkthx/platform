/**
 * The refresh token: what the interface keeps, so that the token is renewed without the
 * person's connector being asked again, and the reader stays signed in while they work.
 *
 * The interface asks for it the way openid-client does it (packages/ui/src/session/signin.ts):
 * the refresh token grant at the token endpoint, with the public client it signed in with.
 */
import { afterAll, describe, expect, test } from 'bun:test'
import * as oidc from 'openid-client'
import { hash } from '../src/keys.ts'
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
    expect(claims(token).exp - claims(token).iat).toBe(3600)
    // A new one, so that the old one is good once.
    expect(renewed.refresh_token).toBeTruthy()
    expect(renewed.refresh_token).not.toBe(tokens.refresh_token)
  })

  test('is answered again at once: a lost answer, or a second tab, is the person’s own', async () => {
    const { tokens } = await signIn(idp.issuer)
    const first = JSON.parse((await grant(idp.issuer, tokens.refresh_token!)).html)
    expect(first.access_token).toBeTruthy()
    // Presented again a moment after its use, it is answered with a token of its own, and
    // the used one is forgotten.
    const second = JSON.parse((await grant(idp.issuer, tokens.refresh_token!)).html)
    expect(second.access_token).toBeTruthy()
    expect(second.refresh_token).not.toBe(first.refresh_token)
    // A third time it is not there to be answered.
    expect(JSON.parse((await grant(idp.issuer, tokens.refresh_token!)).html).error).toBe(
      'invalid_grant'
    )
    // Neither of the two it gave is ended by that.
    for (const one of [first, second])
      expect(
        JSON.parse((await grant(idp.issuer, one.refresh_token)).html).access_token
      ).toBeTruthy()
  })

  test('is good once: a copy presented later ends the chain it belongs to', async () => {
    const { tokens } = await signIn(idp.issuer)
    const other = await signIn(idp.issuer)
    const renewed = JSON.parse((await grant(idp.issuer, tokens.refresh_token!)).html)
    expect(renewed.access_token).toBeTruthy()
    // The token was used a while ago: it was copied, so the person signs in again.
    await idp.storage.sql`UPDATE refresh_tokens SET used = ${Date.now() - 60_000}
                           WHERE id = ${await hash(tokens.refresh_token!)}`
    const again = JSON.parse((await grant(idp.issuer, tokens.refresh_token!)).html)
    expect(again.error).toBe('invalid_grant')
    // Every token of that chain ends with it.
    const successor = JSON.parse((await grant(idp.issuer, renewed.refresh_token)).html)
    expect(successor.error).toBe('invalid_grant')
    // The other sign-in is another chain: it is untouched.
    const elsewhere = JSON.parse((await grant(idp.issuer, other.tokens.refresh_token!)).html)
    expect(elsewhere.access_token).toBeTruthy()
  })

  test('is answered to both of two uses at the same time', async () => {
    const { tokens } = await signIn(idp.issuer)
    // Two uses of one token, at once: the first is the one, and the second is that same
    // moment, so it is answered as well — each with a token of its own.
    const both = await Promise.all([
      grant(idp.issuer, tokens.refresh_token!),
      grant(idp.issuer, tokens.refresh_token!),
    ])
    const answered = both.map((one) => JSON.parse(one.html))
    expect(answered.filter((one) => one.access_token)).toHaveLength(2)
    expect(new Set(answered.map((one) => one.refresh_token)).size).toBe(2)
    // And the used one is gone: it is not a token for as long as the tab keeps asking.
    expect(JSON.parse((await grant(idp.issuer, tokens.refresh_token!)).html).error).toBe(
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

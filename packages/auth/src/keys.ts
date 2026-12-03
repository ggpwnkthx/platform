/**
 * The signing key: one RSA key, made on the first start and kept in storage, so a restart
 * does not invalidate the tokens already handed out. Every key in storage is published, and
 * the newest signs; to rotate, insert a newer one and remove the old one once the tokens it
 * signed have expired.
 *
 * PostgreSQL's pg_oidc_validator finds the key by the token's `kid` and reads `use`, `kid`
 * and `kty` from every published key, so all of them are always present.
 *
 * The tokens themselves are signed by jose: the key in storage is imported as it is, so a
 * key made before jose came here still signs.
 */
import { SignJWT, importJWK, type JWK, type JWTPayload } from 'jose'
import type { Storage } from './storage/store.ts'

const algorithm = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' } as const

export interface Signer {
  sign(claims: Record<string, unknown>): Promise<string>
  jwks: { keys: JsonWebKey[] }
}

export async function loadSigner(storage: Storage): Promise<Signer> {
  let stored = await storage.keys()
  if (!stored.length) {
    const pair = await crypto.subtle.generateKey(
      { ...algorithm, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) },
      true,
      ['sign', 'verify']
    )
    const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey)
    await storage.addKey(
      Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('hex'),
      jwk
    )
    stored = await storage.keys()
  }
  const newest = stored[0]!
  const key = await importJWK(newest.jwk as JWK, 'RS256')
  return {
    jwks: {
      keys: stored.map(({ id, jwk }) => ({
        kty: 'RSA',
        n: jwk.n,
        e: jwk.e,
        kid: id,
        use: 'sig',
        alg: 'RS256',
      })),
    },
    async sign(claims) {
      // The claims are the token's, whole: nothing is added to them.
      return new SignJWT(claims as JWTPayload)
        .setProtectedHeader({ alg: 'RS256', kid: newest.id, typ: 'JWT' })
        .sign(key)
    },
  }
}

/** A random string for codes and handles: 128 bits or more, base64url. */
export const random = (bytes = 24) =>
  Buffer.from(crypto.getRandomValues(new Uint8Array(bytes))).toString('base64url')

/**
 * The hash of a secret, as the key it is found by. A secret that is kept by its hash alone
 * cannot be read back out of the table that keeps it.
 */
export const hash = async (secret: string) =>
  Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret))).toString(
    'base64url'
  )

/** The comparison of two secrets in constant time. */
export function same(a: string, b: string) {
  const x = new TextEncoder().encode(a)
  const y = new TextEncoder().encode(b)
  let diff = x.length ^ y.length
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0)
  return diff === 0
}

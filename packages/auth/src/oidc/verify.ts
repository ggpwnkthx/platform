/**
 * The ID token is verified before anything in it is believed: its signature, against the
 * provider's published keys, and then its claims: who issued it, who it is for, and whether
 * it has ended.
 */
import { decode } from '../keys.ts'
import { discover, keysOf } from './provider.ts'
import type { Settings } from './types.ts'

const algorithms: Record<
  string,
  { key: RsaHashedImportParams | EcKeyImportParams; verify: RsaPssParams | EcdsaParams | Algorithm }
> = {}
for (const bits of [256, 384, 512]) {
  const hash = `SHA-${bits}`
  algorithms[`RS${bits}`] = {
    key: { name: 'RSASSA-PKCS1-v1_5', hash },
    verify: { name: 'RSASSA-PKCS1-v1_5' },
  }
  algorithms[`PS${bits}`] = {
    key: { name: 'RSA-PSS', hash },
    verify: { name: 'RSA-PSS', saltLength: bits / 8 },
  }
  algorithms[`ES${bits}`] = {
    key: { name: 'ECDSA', namedCurve: `P-${bits === 512 ? 521 : bits}` },
    verify: { name: 'ECDSA', hash },
  }
}

/** The key the token was signed with: the one its header names, or the only one there is. */
async function signingKey(s: Settings, header: { alg?: string; kid?: string }, kty: string) {
  for (const fresh of [false, true]) {
    const entry = await discover(s.issuer, fresh)
    const keys = (await keysOf(entry)).filter((k) => k.kty === kty && (k.use ?? 'sig') === 'sig')
    const found = header.kid
      ? keys.find((k) => (k as { kid?: string }).kid === header.kid)
      : keys.length === 1
        ? keys[0]
        : undefined
    if (found) return found
  }
  throw new Error('its ID token is signed with a key it does not publish')
}

export async function verify(token: string, s: Settings): Promise<Record<string, unknown>> {
  const [head, payload, signature] = token.split('.')
  if (!head || !payload || !signature) throw new Error('its ID token is not a JWT')
  const header = decode(head) as { alg?: string; kid?: string }
  const claims = decode(payload) as Record<string, unknown>
  const alg = algorithms[header.alg ?? '']
  if (!alg) throw new Error(`its ID token is signed with ${header.alg}, which is not accepted`)
  const kty = header.alg?.startsWith('ES') ? 'EC' : 'RSA'
  const jwk = await signingKey(s, header, kty)
  const { kty: _, n, e, crv, x, y } = jwk
  const key = await crypto.subtle.importKey(
    'jwk',
    kty === 'RSA' ? { kty, n, e } : { kty, crv, x, y },
    alg.key,
    false,
    ['verify']
  )
  const valid = await crypto.subtle.verify(
    alg.verify,
    key,
    Buffer.from(signature, 'base64url'),
    new TextEncoder().encode(`${head}.${payload}`)
  )
  if (!valid) throw new Error('its ID token signature does not verify')
  const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud]
  if (claims.iss !== s.issuer) throw new Error(`its ID token was issued by ${claims.iss}`)
  if (!audience.includes(s.clientID)) throw new Error('its ID token is for another client')
  if (typeof claims.exp !== 'number' || claims.exp * 1000 < Date.now() - 60_000)
    throw new Error('its ID token has expired')
  return claims
}

/**
 * A stand-in for an issuer that vouches for tokens, with what PostgreSQL 18's own token
 * validator asks of one: the discovery document it fetches, and the keys it verifies the
 * token against. It signs tokens the way an issuer does, so the server may judge them.
 */

export interface Issuer {
  /** The issuer's own address, as the discovery document says it. */
  url: string
  /** A token as this issuer signs one, with the claims it is given. */
  token(claims: Record<string, unknown>): Promise<string>
  stop(): void
}

const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')

/**
 * An issuer at the address it is given, with a key made for the occasion. The key is
 * published as a JWKS, which is what the validator fetches and verifies against.
 */
export async function startIssuer(url: string): Promise<Issuer> {
  const at = new URL(url)
  const key = await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    false,
    ['sign', 'verify']
  )
  const kid = 'the-key-of-this-issuer'
  // The published key says what it is for: PostgreSQL's own token validator reads `use`,
  // and refuses a key that does not say it signs.
  const jwk = {
    ...(await crypto.subtle.exportKey('jwk', key.publicKey)),
    kid,
    alg: 'RS256',
    use: 'sig',
  }
  const server = Bun.serve({
    port: Number(at.port || 80),
    hostname: at.hostname,
    async fetch(request) {
      const asked = new URL(request.url)
      if (asked.pathname === '/.well-known/openid-configuration')
        return Response.json({
          issuer: url,
          jwks_uri: `${url}/jwks`,
          authorization_endpoint: `${url}/auth`,
          token_endpoint: `${url}/token`,
          response_types_supported: ['code'],
          subject_types_supported: ['public'],
          id_token_signing_alg_values_supported: ['RS256'],
        })
      if (asked.pathname === '/jwks') return Response.json({ keys: [jwk] })
      return new Response('Not found\n', { status: 404 })
    },
  })
  const now = () => Math.floor(Date.now() / 1000)
  return {
    url,
    async token(claims) {
      const signed = `${part({ alg: 'RS256', typ: 'JWT', kid })}.${part({
        iss: url,
        sub: '1',
        aud: 'platform-console',
        iat: now(),
        exp: now() + 3600,
        ...claims,
      })}`
      const signature = await crypto.subtle.sign(
        'RSASSA-PKCS1-v1_5',
        key.privateKey,
        Buffer.from(signed)
      )
      return `${signed}.${Buffer.from(signature).toString('base64url')}`
    },
    stop() {
      server.stop(true)
    },
  }
}

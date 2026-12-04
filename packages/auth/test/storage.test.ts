/**
 * Storage and configuration. PostgreSQL is tested when AUTH_TEST_POSTGRES names a server
 * the issuer may create tables on, such as a socket directory: AUTH_TEST_POSTGRES=/var/run/postgresql
 * (with AUTH_TEST_POSTGRES_DATABASE and AUTH_TEST_POSTGRES_USER, by default postgres).
 */
import { describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRemoteJWKSet, exportJWK, generateKeyPair, jwtVerify } from 'jose'
import { parseConfig } from '../src/config/parse.ts'
import { duration } from '../src/config/values.ts'
import { Storage } from '../src/storage/store.ts'
import { claims, HASH, header, passwordSignIn, post, start } from './helpers.ts'

const authorize = (issuer: string) =>
  `${issuer}/auth?client_id=platform-console&redirect_uri=https%3A%2F%2Fapp.example.test%2F&response_type=code&scope=openid+email&code_challenge=x&code_challenge_method=S256`

/** A sign-in through the password form, then the code exchanged for tokens, without PKCE checks. */
async function token(issuer: string, email = 'admin@example.test') {
  const verifier = 'v'.repeat(43)
  const challenge = Buffer.from(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  ).toString('base64url')
  const back = await passwordSignIn(
    issuer,
    authorize(issuer).replace('code_challenge=x', `code_challenge=${challenge}`),
    email
  )
  const code = new URL(back.location).searchParams.get('code')!
  const { html } = await post(`${issuer}/token`, {
    grant_type: 'authorization_code',
    client_id: 'platform-console',
    code,
    code_verifier: verifier,
    redirect_uri: 'https://app.example.test/',
  })
  return JSON.parse(html).access_token as string
}

test('SQLite keeps the signing key, so tokens outlive a restart', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'platform-auth-'))
  try {
    const file = join(dir, 'nested', 'idp.db')
    const first = await start({}, await Storage.open({ type: 'sqlite3', file }))
    const before = await token(first.issuer)
    first.stop()
    await first.storage.close()
    const second = await start({}, await Storage.open({ type: 'sqlite3', file }))
    try {
      const after = await token(second.issuer)
      expect(header(after).kid).toBe(header(before).kid)
      const keys = createRemoteJWKSet(new URL(`${second.issuer}/keys`))
      // The first token names the first server's address as its issuer; its signature is what matters.
      await jwtVerify(before, keys)
      expect(claims(before).email).toBe('admin@example.test')
    } finally {
      second.stop()
      await second.storage.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a key already in storage signs the tokens', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'platform-auth-'))
  const file = join(dir, 'idp.db')
  try {
    // A key made before, and kept: the issuer signs with it, and publishes it.
    const { privateKey, publicKey } = await generateKeyPair('RS256', { extractable: true })
    const jwk = await exportJWK(privateKey)
    const published = (await exportJWK(publicKey)) as { n: string; e: string }
    const storage = await Storage.open({ type: 'sqlite3', file })
    await storage.addKey('the-stored-key', jwk as JsonWebKey)
    const idp = await start({}, storage)
    try {
      const access = await token(idp.issuer)
      expect(header(access).kid).toBe('the-stored-key')
      const { keys } = (await (await fetch(`${idp.issuer}/keys`)).json()) as {
        keys: Record<string, string>[]
      }
      expect(keys).toEqual([
        {
          kty: 'RSA',
          n: published.n,
          e: published.e,
          kid: 'the-stored-key',
          use: 'sig',
          alg: 'RS256',
        },
      ])
      const { payload } = await jwtVerify(access, createRemoteJWKSet(new URL(`${idp.issuer}/keys`)))
      expect(payload.email).toBe('admin@example.test')
    } finally {
      idp.stop()
      await storage.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

describe.if(!!process.env.AUTH_TEST_POSTGRES)('PostgreSQL', () => {
  const open = () =>
    Storage.open({
      type: 'postgres',
      host: process.env.AUTH_TEST_POSTGRES!,
      port: 5432,
      database: process.env.AUTH_TEST_POSTGRES_DATABASE ?? 'postgres',
      user: process.env.AUTH_TEST_POSTGRES_USER ?? 'postgres',
      password: '',
      sslMode: 'disable',
    })

  test('rows written with SQL, in its own types, are read at once', async () => {
    const storage = await open()
    await storage.sql`DELETE FROM passwords; DELETE FROM clients; DELETE FROM connectors`.simple()
    const idp = await start({ staticClients: [] }, storage)
    try {
      // As the platform's identity views write them: pgcrypto's bcrypt, text[], jsonb, NULL.
      await storage.sql.unsafe(
        `INSERT INTO passwords (email, hash, username, user_id, email_verified)
           VALUES ('erin@example.com', '${HASH.replace(/^\$2b\$/, '$2a$')}', 'erin', 'u-erin', NULL);
         INSERT INTO clients (id, secret, name, public, redirect_uris, allowed_connectors)
           VALUES ('platform-console', '', 'Console', true, ARRAY['https://app.example.test/'], '{}');
         INSERT INTO connectors (id, type, name, config)
           VALUES ('corp', 'oidc', 'Corp', '{"issuer": "https://login.invalid", "clientID": "x"}'::jsonb)`
      )
      const client = await storage.client('platform-console')
      expect(client).toMatchObject({
        public: true,
        redirectURIs: ['https://app.example.test/'],
        allowedConnectors: [],
      })
      expect((await storage.connectors())[0]).toMatchObject({
        id: 'corp',
        config: { clientID: 'x' },
      })
      // Two connectors now: allow the console only the password database.
      await storage.sql`UPDATE clients SET allowed_connectors = ARRAY['local'] WHERE id = 'platform-console'`
      const access = await token(idp.issuer, 'Erin@Example.com')
      expect(claims(access)).toMatchObject({
        email: 'erin@example.com',
        email_verified: true,
        aud: 'platform-console',
      })
    } finally {
      idp.stop()
      await storage.sql`DELETE FROM passwords; DELETE FROM clients; DELETE FROM connectors`.simple()
      await storage.close()
    }
  })

  test('the key made on the first start is the one every later start signs with', async () => {
    const [a, b] = await Promise.all([open(), open()])
    try {
      expect((await a.keys())[0]!.id).toBe((await b.keys())[0]!.id)
    } finally {
      await Promise.all([a.close(), b.close()])
    }
  })
})

describe('the configuration', () => {
  const base = {
    issuer: 'https://idp.example.test/',
    frontend: { site: 'https://app.example.test' },
  }
  const quiet = () => undefined

  test("a Dex configuration's keys, with Dex's defaults", () => {
    const config = parseConfig(base, quiet)
    expect(config.issuer).toBe('https://idp.example.test')
    expect(config.basePath).toBe('')
    expect(config.http).toEqual({ hostname: '0.0.0.0', port: 5556 })
    expect(config.expiry).toEqual({
      idTokens: 3600,
      authRequests: 600,
      deviceRequests: 300,
      refreshTokens: 604800,
    })
    expect(config.storage).toEqual({ type: 'memory' })
    expect(config.frontend).toEqual({
      site: 'https://app.example.test',
      path: '/sign-in/',
      extra: { site: 'https://app.example.test' },
    })
    expect(
      parseConfig({ ...base, issuer: 'http://x/dex', web: { http: '[::]:80' } }, quiet)
    ).toMatchObject({
      basePath: '/dex',
      http: { hostname: '::', port: 80 },
    })
  })

  test('durations are Go durations', () => {
    expect(duration('1h30m', 'x')).toBe(5400)
    expect(duration('90s', 'x')).toBe(90)
    expect(duration('1500ms', 'x')).toBe(1.5)
    for (const bad of ['1d', '', 'h', '0s']) expect(() => duration(bad, 'x')).toThrow()
  })

  test('environment values reach storage and connector settings, and password hashes', () => {
    process.env.AUTH_TEST_FILE = '/data/idp.db'
    process.env.AUTH_TEST_HASH = HASH
    const config = parseConfig(
      {
        ...base,
        // biome-ignore lint/suspicious/noTemplateCurlyInString: Dex's ${NAME}, not JavaScript's
        storage: { type: 'sqlite3', config: { file: '${AUTH_TEST_FILE}' } },
        connectors: [
          {
            type: 'oidc',
            id: 'corp',
            config: { issuer: 'https://login.example', clientID: '$AUTH_TEST_FILE' },
          },
        ],
        enablePasswordDB: true,
        staticPasswords: [{ email: 'A@B.example', hashFromEnv: 'AUTH_TEST_HASH', userID: '1' }],
      },
      quiet
    )
    expect(config.storage).toEqual({ type: 'sqlite3', file: '/data/idp.db' })
    expect(config.connectors[0]!.config.clientID).toBe('/data/idp.db')
    expect(config.staticPasswords[0]).toMatchObject({
      email: 'a@b.example',
      hash: HASH,
      username: 'a',
    })
  })

  test('what the issuer cannot do stops it, and what it does not know is reported', () => {
    const oidcWith = (config: Record<string, unknown>) => ({
      type: 'oidc',
      id: 'corp',
      config: { issuer: 'https://login.example', clientID: 'c', ...config },
    })
    const refused: [Record<string, unknown>, string][] = [
      [{ connectors: [{ type: 'github', id: 'gh' }] }, 'type github is not supported'],
      [{ connectors: [{ type: 'oidc', id: 'local' }] }, 'connector local'],
      // A setting it would not honour, such as a restriction on who may sign in, stops it.
      [
        { connectors: [oidcWith({ hostedDomains: ['example.com'] })] },
        'config.hostedDomains is not supported',
      ],
      [
        { connectors: [oidcWith({ allowedGroups: ['dba'] })] },
        'config.allowedGroups is not supported',
      ],
      [
        { connectors: [oidcWith({ claimMapping: { groups: 'roles' } })] },
        'claimMapping.groups is not supported',
      ],
      [{ connectors: [oidcWith({ insecureSkipEmailVerified: 'yes' })] }, 'must be true or false'],
      [{ connectors: [oidcWith({ scopes: 'openid email' })] }, 'config.scopes must list strings'],
      [{ connectors: [oidcWith({ clientID: undefined })] }, 'config.clientID is required'],
      [{ storage: { type: 'etcd' } }, 'storage.type: etcd'],
      [{ oauth2: { responseTypes: ['code', 'token'] } }, 'responseTypes'],
      [{ staticClients: [{ id: 'c' }] }, 'client c: give it a secret'],
      [{ staticPasswords: [{ email: 'a@b', hash: 'plain' }] }, 'not a bcrypt hash'],
      [{ web: { https: '0.0.0.0:443' } }, 'web.https'],
      // Every origin would let any site read a token's answer: it is refused, not widened.
      [{ web: { allowedOrigins: ['*'] } }, 'is not an exact http(s) origin'],
      [{ web: { allowedOrigins: ['https://app.example.test/sign-in'] } }, 'is not an exact'],
      [{ web: { allowedOrigins: ['null'] } }, 'is not an exact'],
      [{ issuer: 'ftp://x' }, 'issuer'],
      [{ frontend: {} }, 'frontend.site is required'],
      [{ frontend: { site: 'ftp://x' } }, 'frontend.site'],
    ]
    for (const [extra, message] of refused)
      expect(() => parseConfig({ ...base, ...extra }, quiet)).toThrow(message)
    const warnings: string[] = []
    parseConfig(
      { ...base, logger: { level: 'debug' }, staticPasswords: [{ email: 'a@b', hash: HASH }] },
      (m) => warnings.push(m)
    )
    expect(warnings).toEqual([
      "auth ignores the configuration's logger: it is not supported.",
      'staticPasswords are unused: enablePasswordDB is not true.',
    ])
  })

  test('a TypeScript configuration may compute itself', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'platform-auth-'))
    try {
      const file = join(dir, 'config.ts')
      await Bun.write(
        file,
        `export default async () => ({
           issuer: 'https://' + ['idp', 'example'].join('.'),
           frontend: { site: 'https://' + ['app', 'example'].join('.') },
         })`
      )
      const { loadConfig } = await import('../src/config/parse.ts')
      expect((await loadConfig(file)).issuer).toBe('https://idp.example')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

test('healthz answers when storage does', async () => {
  const idp = await start()
  try {
    expect(await (await fetch(`${idp.issuer}/healthz`)).text()).toBe('ok')
  } finally {
    idp.stop()
  }
})

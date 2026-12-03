/** Starts the issuer on a free port, with its issuer the address it is reached at. */
import { expect } from 'bun:test'
import * as oidc from 'openid-client'
import { parseConfig } from '../src/config/index.ts'
import { createApp } from '../src/server/index.ts'
import { Storage } from '../src/storage/index.ts'

export const PASSWORD = 'correct horse'
export const HASH = await Bun.password.hash(PASSWORD, { algorithm: 'bcrypt', cost: 4 })

export async function start(config: Record<string, unknown> = {}, storage?: Storage) {
  let app: Awaited<ReturnType<typeof createApp>> | undefined
  const server = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: (r, s) => app!.fetch(r, s) })
  const issuer = `http://127.0.0.1:${server.port}${(config.path as string) ?? ''}`
  delete config.path
  const db = storage ?? (await Storage.open({ type: 'memory' }))
  app = await createApp(
    parseConfig(
      {
        issuer,
        enablePasswordDB: true,
        staticPasswords: [
          { email: 'admin@example.test', hash: HASH, username: 'admin', userID: 'u-admin' },
        ],
        staticClients: [
          {
            id: 'platform-console',
            name: 'Platform console',
            public: true,
            redirectURIs: ['https://app.example.test/'],
          },
          { id: 'platform-psql', name: 'psql', public: true, redirectURIs: ['/device/callback'] },
        ],
        web: { allowedOrigins: ['https://app.example.test'] },
        ...config,
      },
      () => undefined
    ),
    db
  )
  return {
    issuer,
    storage: db,
    stop() {
      app!.close()
      server.stop(true)
    },
  }
}

/** A browser that follows nothing on its own, so each step can be looked at. */
export async function visit(url: string, init: RequestInit = {}) {
  const response = await fetch(url, { redirect: 'manual', ...init })
  return { response, location: response.headers.get('location') ?? '', html: await response.text() }
}
export const post = (
  url: string,
  fields: Record<string, string>,
  headers: Record<string, string> = {}
) =>
  visit(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers },
    body: new URLSearchParams(fields),
  })
/** The form's action on a page the issuer drew. */
export const action = (html: string, base: string) =>
  new URL(/<form method="post" action="([^"]+)"/.exec(html)![1]!.replace(/&amp;/g, '&'), base).href

export const claims = (jwt: string) =>
  JSON.parse(Buffer.from(jwt.split('.')[1]!, 'base64url').toString())
export const header = (jwt: string) =>
  JSON.parse(Buffer.from(jwt.split('.')[0]!, 'base64url').toString())

/** Signs in with the password form, from the authorization URL to the application's redirect. */
export async function passwordSignIn(
  authorizationURL: string,
  email = 'admin@example.test',
  password = PASSWORD
) {
  let step = await visit(authorizationURL)
  if (step.response.status === 303)
    step = await visit(new URL(step.location, authorizationURL).href)
  const done = await post(action(step.html, authorizationURL), { login: email, password })
  return done
}

/**
 * The sign-in the interface does, with openid-client: discovery, an authorization code with
 * PKCE, and the tokens the code is exchanged for.
 */
export async function signIn(issuer: string, email = 'admin@example.test', password = PASSWORD) {
  const config = await oidc.discovery(new URL(issuer), 'platform-console', undefined, oidc.None(), {
    execute: [oidc.allowInsecureRequests],
  })
  const verifier = oidc.randomPKCECodeVerifier()
  const state = oidc.randomState()
  const address = oidc.buildAuthorizationUrl(config, {
    redirect_uri: 'https://app.example.test/',
    scope: 'openid email',
    code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
    code_challenge_method: 'S256',
    state,
  })
  const back = await passwordSignIn(address.href, email, password)
  expect(back.response.status).toBe(303)
  expect(back.location.startsWith('https://app.example.test/?')).toBe(true)
  const tokens = await oidc.authorizationCodeGrant(config, new URL(back.location), {
    pkceCodeVerifier: verifier,
    expectedState: state,
  })
  return { config, tokens }
}

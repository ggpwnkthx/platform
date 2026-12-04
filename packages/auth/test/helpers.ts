/**
 * The issuer, as the tests use it: started on a free port, and driven the way the client's
 * own page drives it — the issuer says which page is to be shown, the page asks for its
 * state, and the page answers it.
 */
import { expect } from 'bun:test'
import * as oidc from 'openid-client'
import { parseConfig } from '../src/config/parse.ts'
import type { PageState } from '../src/pages/index.ts'
import { createApp } from '../src/server/app.ts'
import { Storage } from '../src/storage/store.ts'

export const PASSWORD = 'correct horse'
export const HASH = await Bun.password.hash(PASSWORD, { algorithm: 'bcrypt', cost: 4 })
/** The client's own pages: the site's address, in the tests. */
export const SITE = 'https://app.example.test'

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
        web: { allowedOrigins: [SITE] },
        frontend: { site: SITE },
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

/** The handle in the address the issuer sends the browser to. */
export const handleOf = (address: string) =>
  new URL(address).hash.replace(/^#/, '').match(/(?:^|&)i=([^&]+)/)?.[1] ?? ''

/** The state of the page the client is to draw. */
export const stateOf = async (issuer: string, handle: string) =>
  (await (await fetch(`${issuer}/interaction/${handle}`)).json()) as PageState

/**
 * The page the issuer wants shown: the browser is sent to the client's own sign-in page,
 * and the state of that page is what the client draws.
 */
export async function shown(issuer: string, url: string) {
  const handle = handleOf(url)
  if (handle) return { handle, state: await stateOf(issuer, handle), location: url }
  let step = await visit(url)
  for (let i = 0; i < 6 && step.response.status === 303; i++) {
    const next = new URL(step.location, url)
    const handle = handleOf(next.href)
    if (handle) return { handle, state: await stateOf(issuer, handle), location: next.href }
    step = await visit(next.href)
  }
  return { handle: '', state: null, location: step.location }
}

/** The answer the client sends the issuer, and what it is told. The page is the site's, so it says so. */
export async function answer(
  action: string,
  fields: Record<string, string>,
  headers: Record<string, string> = {}
) {
  const response = await fetch(action, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Origin: SITE,
      ...headers,
    },
    body: JSON.stringify(fields),
  })
  return {
    response,
    result: (await response.json()) as { ok: boolean; redirect?: string; message?: string },
  }
}

/** Signs in with a password: the page the client is to draw, and the answer to it. */
export async function passwordSignIn(
  issuer: string,
  authorizationURL: string,
  email = 'admin@example.test',
  password = PASSWORD
) {
  const { handle, state } = await shown(issuer, authorizationURL)
  if (state?.page !== 'password')
    throw new Error(`The issuer did not ask for a password: ${JSON.stringify(state)}`)
  const done = await answer(state.action, { login: email, password })
  return { ...done, handle, state, location: done.result.redirect ?? '' }
}

/** The device flow, as a person goes through it: the code, then the password. */
export async function deviceSignIn(
  issuer: string,
  verificationURI: string,
  userCode: string,
  email = 'admin@example.test',
  password = PASSWORD
) {
  const { state } = await shown(issuer, verificationURI)
  if (state?.page !== 'device')
    throw new Error(`The issuer did not ask for a code: ${JSON.stringify(state)}`)
  const typed = await answer((state as { action: string }).action, { user_code: userCode })
  if (!typed.result.ok) throw new Error('The code was refused.')
  const next = await shown(issuer, typed.result.redirect!)
  if (next.state?.page !== 'password')
    throw new Error(`The issuer did not ask for a password: ${JSON.stringify(next.state)}`)
  const signedIn = await answer((next.state as { action: string }).action, {
    login: email,
    password,
  })
  if (!signedIn.result.ok) throw new Error('The password was refused.')
  return shown(issuer, signedIn.result.redirect!)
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
  const back = await passwordSignIn(issuer, address.href, email, password)
  expect(back.response.status).toBe(200)
  expect(back.location.startsWith('https://app.example.test/?')).toBe(true)
  const tokens = await oidc.authorizationCodeGrant(config, new URL(back.location), {
    pkceCodeVerifier: verifier,
    expectedState: state,
  })
  return { config, tokens }
}

export const claims = (jwt: string) =>
  JSON.parse(Buffer.from(jwt.split('.')[1]!, 'base64url').toString())
export const header = (jwt: string) =>
  JSON.parse(Buffer.from(jwt.split('.')[0]!, 'base64url').toString())

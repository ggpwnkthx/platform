/** Starts the issuer on a free port, with its issuer the address it is reached at. */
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

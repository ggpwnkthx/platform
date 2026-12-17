import { test as declared } from 'bun:test'
import { startRelay, type Relay, type Settings } from '../src/server.ts'
import { AUTH_SECONDS } from '../src/limits.ts'
import { Socket } from './driver.ts'
import { certificate } from './upstream.ts'
import { answer, challenge, start } from './wire.ts'

export * from './driver.ts'
export * from './upstream.ts'
export * from './wire.ts'

/** The origin the relay is told to expect. */
export const origin = 'https://app.example'

/**
 * Whether the certificate the relay and the stand-in serve can be made: `openssl` from PATH
 * makes it, so where it cannot be the tests that serve TLS are skipped, and said so once,
 * rather than each of them failing with a spawn error of its own.
 */
export const tls = (() => {
  try {
    certificate()
    return true
  } catch (error) {
    // What went wrong is said as it is: openssl is not there, or it is there and refused. A
    // runner that cannot make the certificate must not pass by skipping: CI asks for the
    // tests, and says so, so that a missing openssl is a failure there and a notice here.
    const missing = (error as { code?: string }).code === 'ENOENT'
    const said = missing
      ? 'openssl is not on PATH'
      : `openssl could not make the certificate: ${error instanceof Error ? error.message : String(error)}`
    if (process.env.RELAY_TESTS_REQUIRE_TLS)
      throw new Error(
        `${said}, and RELAY_TESTS_REQUIRE_TLS is set: the relay tests that serve TLS are required.`,
        { cause: error }
      )
    console.warn(
      `${said}: the relay tests that serve TLS are skipped. Set RELAY_TESTS_REQUIRE_TLS=1 to fail instead.`
    )
    return false
  }
})()

/** The tests that serve TLS, which are skipped where their certificate cannot be made. */
export const test = declared.skipIf(!tls)

/** A relay a test made, and whether it answers in the clear: behind an edge that ends TLS. */
export type TestRelay = Relay & Disposable & { readonly plain: boolean }

/**
 * The relay as the tests run it: on ports of its own, and saying nothing. It stops when the
 * test that made it is over.
 */
function make(overrides: Partial<Settings>): TestRelay {
  const relay = startRelay({
    host: 'localhost',
    port: 5432,
    database: 'app',
    origins: [origin],
    listen: 'localhost',
    listenPort: 0,
    max: 10,
    perRole: 4,
    perIP: 4,
    maxLoggingIn: 8,
    loginSeconds: AUTH_SECONDS,
    upgradesPerIP: 32,
    ttl: 15,
    upstreamAuth: 'oauth',
    upstreamAlpn: 'required',
    peer: 'socket',
    logLevel: 'off',
    metricsBind: '127.0.0.1',
    metricsPort: 0,
    ...overrides,
  })
  return { ...relay, plain: overrides.cert === undefined, [Symbol.dispose]: relay.stop }
}

/** The relay holding TLS for the browser itself, and trusting the stand-in for PostgreSQL. */
export function relayFor(overrides: Partial<Settings> = {}): TestRelay {
  return make({ cert: certificate(), key: certificate(), ca: certificate(), ...overrides })
}

/**
 * The relay behind an edge that terminates TLS: no certificate of its own, PostgreSQL trusted
 * by the runtime, and a session counted by the address the edge forwards.
 */
export function edgeRelayFor(overrides: Partial<Settings> = {}): TestRelay {
  return make({ peer: 'forwarded', ...overrides })
}

/** The headers of a request: the origin it is from, and what an edge says it forwarded. */
function headers(from: string, forwarded?: string): Record<string, string> {
  return forwarded === undefined ? { origin: from } : { origin: from, 'x-forwarded-for': forwarded }
}

/** A request to the relay's own listener, from the origin it expects or from another. */
export function get(
  relay: TestRelay,
  path: string,
  from = origin,
  forwarded?: string
): Promise<Response> {
  return fetch(`${relay.plain ? 'http' : 'https'}://localhost:${relay.port}${path}`, {
    headers: headers(from, forwarded),
    ...(relay.plain ? {} : { tls: { ca: certificate() } }),
  })
}

/** What the relay's metrics say now. */
export async function scrape(relay: Relay): Promise<string> {
  return (await fetch(`http://127.0.0.1:${relay.metricsPort}/metrics`)).text()
}

/** Bytes as they arrive: Bun hands them over as buffers, not as arrays. */
export type Bytes = Buffer

/** Open a socket to the relay, from the origin it expects or from another, and wait for it. */
export function connect(
  relay: TestRelay,
  from = origin,
  forwarded?: string
): Promise<Bun.WebSocket> {
  const ws = new Socket(`${relay.plain ? 'ws' : 'wss'}://localhost:${relay.port}/pg`, {
    tls: relay.plain ? undefined : { ca: certificate() },
    headers: headers(from, forwarded),
  })
  ws.binaryType = 'nodebuffer'
  return new Promise((resolve, reject) => {
    ws.addEventListener('open', () => resolve(ws), { once: true })
    ws.addEventListener(
      'error',
      (event) =>
        reject(new Error((event as ErrorEvent).message ?? 'The relay refused the connection')),
      { once: true }
    )
  })
}

/** Open a socket and log in as the reader: the startup packet, the challenge, the answer. */
export async function login(
  relay: TestRelay,
  token = 't',
  forwarded?: string
): Promise<Bun.WebSocket> {
  const ws = await connect(relay, origin, forwarded)
  ws.send(start)
  if (!(await said(ws)).equals(challenge)) throw new Error('Expected the challenge')
  ws.send(answer(token))
  return ws
}

/** The next message the relay sends, as bytes. */
export function said(ws: Bun.WebSocket): Promise<Bytes> {
  return new Promise((resolve) => {
    ws.addEventListener('message', (event) => resolve((event as MessageEvent).data as Bytes), {
      once: true,
    })
  })
}

/** The session is open when PostgreSQL says it is ready. */
export function ready(ws: Bun.WebSocket): Promise<void> {
  return new Promise((resolve) => {
    ws.addEventListener('message', (event) => {
      if ((event as MessageEvent).data[0] === 90) resolve()
    })
  })
}

/** How the socket ended. */
export function closed(ws: Bun.WebSocket): Promise<{ code: number; reason: string }> {
  return new Promise((resolve) => {
    ws.addEventListener(
      'close',
      (event) =>
        resolve({ code: (event as CloseEvent).code, reason: (event as CloseEvent).reason }),
      { once: true }
    )
  })
}

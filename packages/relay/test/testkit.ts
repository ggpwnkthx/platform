import { test as declared } from 'bun:test'
import { startRelay, type Relay, type Settings } from '../src/server.ts'
import { AUTH_SECONDS } from '../src/limits.ts'
import { certificate } from './upstream.ts'
import { answer, challenge, start } from './wire.ts'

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

/**
 * The relay as the tests run it: on ports of its own, trusting the stand-in, and saying
 * nothing. It stops when the test that made it is over.
 */
export function relayFor(overrides: Partial<Settings> = {}): Relay & Disposable {
  const relay = startRelay({
    cert: certificate(),
    key: certificate(),
    ca: certificate(),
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
    logLevel: 'off',
    metricsBind: '127.0.0.1',
    metricsPort: 0,
    ...overrides,
  })
  return { ...relay, [Symbol.dispose]: relay.stop }
}

/** A request to the relay's own listener, from the origin it expects or from another. */
export function get(relay: Relay, path: string, from = origin): Promise<Response> {
  return fetch(`https://localhost:${relay.port}${path}`, {
    headers: { origin: from },
    tls: { ca: certificate() },
  })
}

/** What the relay's metrics say now. */
export async function scrape(relay: Relay): Promise<string> {
  return (await fetch(`http://127.0.0.1:${relay.metricsPort}/metrics`)).text()
}

/** Bytes as they arrive: Bun hands them over as buffers, not as arrays. */
export type Bytes = Buffer

/**
 * Bun's WebSocket: the one that takes a certificate and an origin. The DOM's, which the
 * types say by default, knows neither.
 */
const Socket = WebSocket as unknown as new (
  url: string,
  options?: Bun.WebSocketOptions
) => Bun.WebSocket

/** Open a socket to the relay, from the origin it expects or from another, and wait for it. */
export function connect(relay: Relay, from = origin): Promise<Bun.WebSocket> {
  const ws = new Socket(`wss://localhost:${relay.port}/pg`, {
    tls: { ca: certificate() },
    headers: { Origin: from },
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
export async function login(relay: Relay, token = 't'): Promise<Bun.WebSocket> {
  const ws = await connect(relay)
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

/**
 * The socket the Neon driver is given: bytes it can read, and the origin the relay wants.
 *
 * The origin is the one the relay is told to expect, unless a test says otherwise: a live
 * relay is told its own.
 */
export class DriverSocket {
  readonly #socket: Bun.WebSocket
  readonly #listeners = new Map<string, ((event: Event) => void)[]>()
  binaryType = 'arraybuffer'

  constructor(url: string, ca?: Buffer, from: string = origin) {
    this.#socket = new Socket(url, {
      tls: ca ? { ca } : undefined,
      headers: { Origin: from },
    })
    this.#socket.binaryType = 'nodebuffer'
    for (const type of ['open', 'message', 'close', 'error'] as const)
      this.#socket.addEventListener(type, (event) => {
        for (const listener of this.#listeners.get(type) ?? []) listener(event)
      })
  }

  get readyState(): number {
    return this.#socket.readyState
  }
  close(code?: number, reason?: string): void {
    this.#socket.close(code, reason)
  }
  send(data: unknown): void {
    this.#socket.send(data as string | Uint8Array | ArrayBuffer | Blob)
  }
  addEventListener(
    type: 'open' | 'message' | 'close' | 'error',
    listener: (event: Event) => void
  ): void {
    this.#listeners.set(type, [...(this.#listeners.get(type) ?? []), listener])
  }
}

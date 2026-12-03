import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** The origin the relay is told to expect. */
export const origin = 'https://app.example'

export function word(n: number): Buffer {
  const b = Buffer.alloc(4)
  b.writeUInt32BE(n)
  return b
}

export function packet(body: Buffer): Buffer {
  return Buffer.concat([word(body.length + 4), body])
}

export function message(type: string, body: Buffer): Buffer {
  return Buffer.concat([Buffer.from(type), packet(body)])
}

/** A startup packet, as the browser would send it. */
export const start = packet(
  Buffer.concat([word(196608), Buffer.from('user\0reader\0database\0app\0\0')])
)

export function auth(n: number, data = ''): Buffer {
  return message('R', Buffer.concat([word(n), Buffer.from(data)]))
}

/** The browser's answer to the OAUTHBEARER challenge, carrying the token it signs in with. */
export function answer(token = 't'): Buffer {
  return message(
    'p',
    Buffer.concat([
      Buffer.from('OAUTHBEARER\0'),
      word(18 + token.length),
      Buffer.from(`n,,\x01auth=Bearer ${token}\x01\x01`),
    ])
  )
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

/** Open a socket to the relay, and wait for it to be open. */
export function open(url: string, options?: Bun.WebSocketOptions): Promise<Bun.WebSocket> {
  const ws = new Socket(url, options)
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

/** The next message the relay sends, as bytes. */
export function said(ws: Bun.WebSocket): Promise<Bytes> {
  return new Promise((resolve) => {
    ws.addEventListener('message', (event) => resolve((event as MessageEvent).data as Bytes), {
      once: true,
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
    this.#socket.addEventListener('open', (event) => this.dispatch('open', event))
    this.#socket.addEventListener('message', (event) => this.dispatch('message', event))
    this.#socket.addEventListener('close', (event) => this.dispatch('close', event))
    this.#socket.addEventListener('error', (event) => this.dispatch('error', event))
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
    const list = this.#listeners.get(type) ?? []
    list.push(listener)
    this.#listeners.set(type, list)
  }
  dispatch(type: string, event: Event): void {
    for (const listener of this.#listeners.get(type) ?? []) listener(event)
  }
}

/** A certificate for the relay and the upstream, made for this test. */
export function certificate(): { dir: string; cert: Buffer; key: Buffer } {
  const dir = mkdtempSync(join(tmpdir(), 'relay-'))
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-days',
      '1',
      '-subj',
      '/CN=localhost',
      '-addext',
      'subjectAltName=DNS:localhost',
      '-keyout',
      dir + '/key',
      '-out',
      dir + '/cert',
    ],
    { stdio: 'ignore' }
  )
  return {
    dir,
    cert: readFileSync(dir + '/cert'),
    key: readFileSync(dir + '/key'),
  }
}

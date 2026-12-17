/**
 * The socket the Neon driver is given: bytes it can read, and the origin the relay wants.
 */

/**
 * Bun's WebSocket: the one that takes a certificate and an origin. The DOM's, which the
 * types say by default, knows neither.
 */
export const Socket = WebSocket as unknown as new (
  url: string,
  options?: Bun.WebSocketOptions
) => Bun.WebSocket

/**
 * A live relay is told its own origin, so the socket takes the one it is given: `undefined`
 * sends no origin at all, which the relay refuses.
 */
export class DriverSocket {
  readonly #socket: Bun.WebSocket
  readonly #listeners = new Map<string, ((event: Event) => void)[]>()
  binaryType = 'arraybuffer'

  constructor(url: string, ca: Buffer | undefined, from: string | undefined) {
    this.#socket = new Socket(url, {
      tls: ca ? { ca } : undefined,
      headers: from ? { Origin: from } : {},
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

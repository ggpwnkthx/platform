/**
 * Bytes that have arrived and are waiting to be read, in order. A session keeps one of these
 * for each end: what the browser sent, and what PostgreSQL sent. The relay reads exact
 * lengths from it, so a message that arrives in pieces is still read whole.
 */
export class Inbox {
  #chunks: Uint8Array[] = []
  #length = 0
  #waiter: (() => void) | null = null
  #failure: Error | null = null

  /** Bytes waiting to be read. */
  get buffered(): number {
    return this.#length
  }

  /** Bytes that arrived, for the reader to take. */
  push(chunk: Uint8Array): void {
    if (this.#failure || !chunk || !chunk.length) return
    this.#chunks.push(chunk)
    this.#length += chunk.length
    this.#wake()
  }

  /** The peer is gone: a read that can no longer be satisfied fails. */
  fail(error: Error): void {
    if (this.#failure) return
    this.#failure = error
    this.#wake()
  }

  #wake(): void {
    const waiter = this.#waiter
    if (!waiter) return
    this.#waiter = null
    waiter()
  }

  /** Exactly `count` bytes, in order: fewer only when the peer fails or closes. */
  async read(count: number): Promise<Uint8Array> {
    while (this.#length < count) {
      if (this.#failure) throw this.#failure
      await new Promise<void>((resolve) => {
        this.#waiter = resolve
      })
    }
    return this.take(count)
  }

  /** What has arrived: at least one byte, or the wait for it. */
  async readSome(): Promise<Uint8Array> {
    while (!this.#length) {
      if (this.#failure) throw this.#failure
      await new Promise<void>((resolve) => {
        this.#waiter = resolve
      })
    }
    return this.take(this.#length)
  }

  take(count: number): Uint8Array {
    const out = new Uint8Array(count)
    let at = 0
    while (at < count) {
      const chunk = this.#chunks[0] as Uint8Array
      const take = Math.min(count - at, chunk.length)
      out.set(chunk.subarray(0, take), at)
      at += take
      if (take === chunk.length) this.#chunks.shift()
      else this.#chunks[0] = chunk.subarray(take)
    }
    this.#length -= count
    return out
  }
}

/**
 * One end of a session: what it sends, and what it has sent us. The protocol reads from
 * `read` and writes with `write`; the transport behind it decides what those mean.
 */
export class Peer {
  readonly inbox = new Inbox()
  #write: (bytes: Uint8Array) => void | Promise<void>

  constructor(write: (bytes: Uint8Array) => void | Promise<void>) {
    this.#write = write
  }

  /** Send bytes to this end. */
  write(bytes: Uint8Array): void | Promise<void> {
    return this.#write(bytes)
  }

  read(count: number): Promise<Uint8Array> {
    return this.inbox.read(count)
  }

  readSome(): Promise<Uint8Array> {
    return this.inbox.readSome()
  }

  push(chunk: Uint8Array): void {
    this.inbox.push(chunk)
  }

  fail(error: Error): void {
    this.inbox.fail(error)
  }
}

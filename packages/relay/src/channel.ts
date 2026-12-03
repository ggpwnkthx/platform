/**
 * One end of a session: the bytes it has sent us, in order, and the way to send it bytes.
 *
 * What arrives waits here until it is taken. While the login is read, the protocol reads exact
 * lengths from it, so a message that arrives in pieces is still read whole. Once the login is
 * done nothing is read any more: the session takes what has arrived, and carries it on.
 */
export class Peer {
  #chunks: Buffer[] = []
  #waiter?: () => void
  #failed = false
  /** Bytes waiting to be taken. */
  buffered = 0

  constructor(
    /** Send bytes to this end. */
    readonly write: (bytes: Buffer) => void
  ) {}

  /** Bytes that arrived. */
  push(chunk: Buffer): void {
    this.#chunks.push(chunk)
    this.buffered += chunk.length
    this.#waiter?.()
  }

  /** The session is over: every read fails from here on, whatever has arrived. */
  fail(): void {
    this.#failed = true
    this.#waiter?.()
  }

  /** Exactly `count` bytes, in order, once they have arrived. */
  async read(count: number): Promise<Buffer> {
    while (!this.#failed && this.buffered < count)
      await new Promise<void>((resolve) => {
        this.#waiter = resolve
      })
    if (this.#failed) throw new Error('Disconnected')
    return this.take(count)
  }

  /** The first `count` bytes of what has arrived: all of it, unless told otherwise. */
  take(count = this.buffered): Buffer {
    const all = Buffer.concat(this.#chunks)
    this.#chunks = [all.subarray(count)]
    this.buffered -= count
    return all.subarray(0, count)
  }
}

import type { ServerWebSocket } from 'bun'
import type { TLSSocket } from 'node:tls'
import { Peer } from './channel.ts'
import type { Session } from './session.ts'

/** What Bun keeps for an upgraded socket. */
export interface SessionData {
  ip: string
  session?: Session
}

/** Bytes queued towards the browser before the relay waits for the socket to drain. */
const HIGH_WATER = 256 * 1024
/** Bytes queued for either end before the session is closed rather than grown. */
const MAX_PENDING = 4 * 1024 * 1024

/** What the pump counts, as it moves the bytes. */
export interface PumpMetrics {
  readonly bytes: { add(data: { direction: string }, value: number): void }
  readonly pending: { set(data: { direction: string }, value: number): void }
}

/**
 * The bytes of a session, both ways: what the browser sent, and what PostgreSQL sent.
 *
 * The browser's side is a bounded queue: the socket takes what it can, and the rest waits
 * for the socket to drain. Nothing grows without a limit.
 */
export class Pump {
  readonly #ws: ServerWebSocket<SessionData>
  readonly #metrics: PumpMetrics
  readonly #fault: (outcome: 'overload' | 'client_closed' | 'upstream_failure' | 'ok') => void
  readonly #client: Peer
  readonly #pending: { bytes: Uint8Array; resolve: () => void }[] = []
  #pendingBytes = 0
  #bytesIn = 0
  #bytesOut = 0
  #closed = false
  #db: TLSSocket | null = null
  #dbPeer: Peer | null = null

  constructor(
    ws: ServerWebSocket<SessionData>,
    metrics: PumpMetrics,
    fault: (outcome: 'overload' | 'client_closed' | 'upstream_failure' | 'ok') => void
  ) {
    this.#ws = ws
    this.#metrics = metrics
    this.#fault = fault
    this.#client = new Peer((bytes) => this.toClient(bytes))
  }

  /** The browser's end of the session: what it sent, and what it may send next. */
  get client(): Peer {
    return this.#client
  }

  /** How many bytes the browser has sent. */
  get bytesIn(): number {
    return this.#bytesIn
  }

  /** How many bytes the browser has been sent. */
  get bytesOut(): number {
    return this.#bytesOut
  }

  /** Something ended the session: an overload, or the database going away. */
  fault(outcome: 'overload' | 'client_closed' | 'upstream_failure' | 'ok'): void {
    this.#fault(outcome)
  }

  /** The session is over: nothing more is moved, and nothing is left waiting. */
  close(): void {
    this.#closed = true
    this.#client.fail(new Error('Disconnected'))
    this.#dbPeer?.fail(new Error('Disconnected'))
    for (const { resolve } of this.#pending.splice(0)) resolve()
    this.#pendingBytes = 0
    this.#db?.destroy()
    this.#db = null
    this.#dbPeer = null
  }

  /** What the browser sent. The protocol is binary: a text frame is not one. */
  receive(message: Buffer): void {
    if (this.#closed) return
    this.#bytesIn += message.length
    this.#client.push(new Uint8Array(message))
    if (this.#client.inbox.buffered > MAX_PENDING) this.#fault('overload')
  }

  /** PostgreSQL's end of the session, and the socket it speaks over. */
  attach(socket: TLSSocket, peer: Peer): void {
    this.#db = socket
    this.#dbPeer = peer
  }

  /** Bytes for the browser: queued, and sent as the socket has room for them. */
  toClient(bytes: Uint8Array): Promise<void> {
    if (this.#closed) return Promise.resolve()
    return new Promise((resolve) => {
      this.#pending.push({ bytes, resolve })
      this.#pendingBytes += bytes.length
      this.#metrics.pending.set({ direction: 'to_client' }, this.#pendingBytes)
      if (this.#pendingBytes > MAX_PENDING) {
        this.#fault('overload')
        return
      }
      this.flush()
    })
  }

  /** The socket has room again: what was waiting goes. */
  flush(): void {
    while (
      this.#pending.length &&
      this.#ws.readyState === 1 &&
      this.#ws.getBufferedAmount() < HIGH_WATER
    ) {
      const { bytes, resolve } = this.#pending.shift() as {
        bytes: Uint8Array
        resolve: () => void
      }
      this.#pendingBytes -= bytes.length
      this.#metrics.pending.set({ direction: 'to_client' }, this.#pendingBytes)
      if (this.#ws.send(bytes)) {
        this.#bytesOut += bytes.length
        this.#metrics.bytes.add({ direction: 'to_client' }, bytes.length)
        resolve()
        continue
      }
      // The socket would drop it: keep it until the socket drains.
      this.#pending.unshift({ bytes, resolve })
      this.#pendingBytes += bytes.length
      return
    }
  }

  /** Bytes for PostgreSQL: written, and held while the socket has no room. */
  async toDatabase(bytes: Uint8Array): Promise<void> {
    const socket = this.#db
    if (!socket || this.#closed) return
    const flushed = socket.write(bytes)
    this.#metrics.bytes.add({ direction: 'to_database' }, bytes.length)
    this.#metrics.pending.set({ direction: 'to_database' }, socket.writableLength ?? 0)
    if (!flushed || (socket.writableLength ?? 0) > HIGH_WATER) await waitForDrain(socket)
  }

  /** The browser's bytes go to PostgreSQL, as they come. */
  async pumpClient(): Promise<void> {
    try {
      while (!this.#closed) {
        await this.toDatabase(await this.#client.readSome())
      }
    } catch {
      this.#fault('client_closed')
    }
  }

  /** PostgreSQL's bytes go to the browser, as they come. */
  async pumpDatabase(): Promise<void> {
    try {
      while (!this.#closed) {
        await this.toClient(await (this.#dbPeer as Peer).readSome())
      }
    } catch {
      this.#fault('client_closed')
    }
  }
}

/** Wait until the socket has room again. The check comes after the listener, so the event is not missed. */
export function waitForDrain(socket: TLSSocket): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      socket.off('drain', done)
      resolve()
    }
    socket.on('drain', done)
    if (!(socket.writableLength ?? 0)) done()
  })
}

import net from 'node:net'
import tls from 'node:tls'
import { message, word } from './testkit.ts'

/**
 * A PostgreSQL 18 with the token validator, as the relay's upstream: TLS with the
 * protocol's ALPN, the OAuth challenge, and the bearer the client sends.
 *
 * The relay speaks to PostgreSQL the way a client does, so a stand-in for it has to answer
 * the way PostgreSQL does: the challenge first, the client's answer second, and the session
 * after that.
 *
 * With an engine behind it, the stand-in is the validator in front of the database: it
 * answers the challenge and checks the bearer, and the session that follows goes to the
 * engine, which is a database without the validator's own.
 */
export class Upstream {
  readonly #server: tls.Server
  #port = 0
  /** The bearer the client sent, if it sent one. */
  bearer: string | null = null

  constructor(
    cert: Buffer,
    key: Buffer,
    /**
     * The token the upstream accepts: a bearer, or a check that says whether this one may.
     * A check is what an issuer's own signature is: the token is what it is, and the
     * stand-in checks it the way PostgreSQL's validator does.
     */
    private readonly accept: string | ((bearer: string) => boolean | Promise<boolean>),
    /** The database behind the validator, if there is one. */
    private readonly engine?: { host: string; port: number }
  ) {
    this.#server = tls.createServer({ cert, key, ALPNProtocols: ['postgresql'] }, (socket) =>
      this.#session(socket)
    )
  }

  /** The port the upstream listens on, once it is listening. */
  get port(): number {
    return this.#port
  }

  /** Start listening, and wait for it. */
  async listen(): Promise<number> {
    await new Promise<void>((resolve) => {
      this.#server.listen(0, 'localhost', () => resolve())
    })
    this.#port = (this.#server.address() as { port: number }).port
    return this.#port
  }

  /** Stop listening. */
  close(): void {
    this.#server.close()
  }

  /** One session: the startup packet, the challenge, the answer, and then the session. */
  #session(socket: tls.TLSSocket): void {
    let startup: Buffer | null = null
    let engine: net.Socket | null = null
    /** The engine's own handshake, held until the browser has answered the challenge. */
    const held: Buffer[] = []
    /** Whether the browser has answered the challenge yet. */
    const state = { opening: true }
    socket.on('error', () => undefined)
    socket.on('data', (chunk: Buffer) => {
      if (!startup) {
        startup = chunk
        // The challenge: the OAuth mechanism, and nothing else.
        socket.write(
          Buffer.concat([
            Buffer.from('R'),
            word(4 + 4 + 'OAUTHBEARER\0\0'.length),
            word(10),
            Buffer.from('OAUTHBEARER\0\0'),
          ])
        )
        if (this.engine) engine = this.#openEngine(socket, startup, held, state)
        return
      }
      if (state.opening) {
        // The client's answer: the bearer it signed in with.
        const said = chunk.toString('latin1')
        // biome-ignore lint/suspicious/noControlCharactersInRegex: the SASL frame is delimited by \x01
        const bearer = /\x01auth=Bearer ([^\x01]+)\x01/i.exec(said)?.[1] ?? null
        this.bearer = bearer
        void this.#answer(socket, engine, bearer, state, held)
        return
      }
      // The session itself: the browser's bytes go to the database.
      engine?.write(chunk)
    })
  }

  /** Whether the bearer may open the session, and what follows from that. */
  async #answer(
    socket: tls.TLSSocket,
    engine: net.Socket | null,
    bearer: string | null,
    state: { opening: boolean },
    held: Buffer[]
  ): Promise<void> {
    const allowed =
      bearer !== null &&
      (typeof this.accept === 'function' ? await this.accept(bearer) : bearer === this.accept)
    if (!allowed) {
      socket.end(
        message('E', Buffer.from('SFATAL\0C28000\0MOAuth bearer authentication failed\0\0'))
      )
      engine?.destroy()
      return
    }
    state.opening = false
    // The session is open: PostgreSQL says so, with its key and its readiness.
    socket.write(message('R', word(0)))
    if (held.length) for (const frame of held) socket.write(frame)
    else
      socket.write(
        Buffer.concat([message('K', Buffer.from('12345678')), message('Z', Buffer.from('I'))])
      )
    held = []
  }

  /** The database behind the validator: it is opened with the same startup packet. */
  #openEngine(
    socket: tls.TLSSocket,
    startup: Buffer,
    held: Buffer[],
    state: { opening: boolean }
  ): net.Socket {
    const engine = net.connect(this.engine!.port, this.engine!.host)
    let rest = Buffer.alloc(0)
    engine.on('error', () => undefined)
    // The engine's connection ends with the session's: a database counts its connections.
    socket.on('close', () => engine.destroy())
    engine.on('data', (chunk: Buffer) => {
      rest = Buffer.concat([rest, chunk])
      for (const frame of frames(rest)) {
        rest = rest.subarray(frame.length)
        if (state.opening) {
          // The engine's own handshake is held: the validator answers the browser itself.
          // The engine's AuthenticationOk is not the validator's: only one is sent.
          if (frame[0] === 0x52 && frame.length === 9) continue
          held.push(frame)
          continue
        }
        socket.write(frame)
      }
    })
    engine.write(startup)
    return engine
  }
}

/** The messages in a stream of PostgreSQL's frames, and what is left over. */
function* frames(buffer: Buffer): Generator<Buffer> {
  let at = 0
  while (at + 5 <= buffer.length) {
    const size = buffer.readInt32BE(at + 1)
    if (size < 4 || at + 1 + size > buffer.length) break
    yield buffer.subarray(at, at + 1 + size)
    at += 1 + size
  }
}

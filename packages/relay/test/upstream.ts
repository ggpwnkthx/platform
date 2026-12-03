import { execFileSync } from 'node:child_process'
import type { AddressInfo } from 'node:net'
import tls from 'node:tls'
import { answer, auth, backendKey, challenge, message } from './wire.ts'

let pem: Buffer | undefined
/**
 * The certificate the relay and the stand-in serve, with its key, in one PEM. It is made once,
 * by `openssl`, and it signs itself: whoever serves it is trusted by naming it as the authority.
 */
export function certificate(): Buffer {
  pem ??= execFileSync(
    'openssl',
    [
      ...['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=localhost'],
      ...['-addext', 'subjectAltName=DNS:localhost', '-keyout', '/dev/stdout'],
    ],
    { stdio: ['ignore', 'pipe', 'ignore'] }
  )
  return pem
}

/** A stand-in for PostgreSQL: TLS with the protocol's ALPN, on a port of its own. */
export async function listen(session: (socket: tls.TLSSocket) => void) {
  const server = tls.createServer(
    { cert: certificate(), key: certificate(), ALPNProtocols: ['postgresql'] },
    (socket) => {
      socket.on('error', () => {})
      session(socket)
    }
  )
  await new Promise<void>((resolve) => server.listen(0, 'localhost', resolve))
  return { port: (server.address() as AddressInfo).port, [Symbol.dispose]: () => server.close() }
}

/**
 * PostgreSQL 18 with the token validator, as far as the relay sees it: the challenge first,
 * the client's answer second, and the session after that, for the reader with the one bearer
 * it accepts. The session echoes what it is sent: the relay carries it, and does not read it.
 * A cancellation is kept, for the test to see.
 */
export async function postgres(bearer = 't') {
  const cancelled: Buffer[] = []
  const server = await listen((socket) =>
    socket.once('data', (first: Buffer) => {
      if (first.readUInt32BE(4) === 80877102) {
        cancelled.push(first)
        return socket.end()
      }
      socket.write(challenge)
      socket.once('data', (response: Buffer) => {
        if (!first.includes('user\0reader\0') || !response.equals(answer(bearer)))
          return socket.end(
            message('E', Buffer.from('SFATAL\0C28000\0MOAuth bearer authentication failed\0\0'))
          )
        socket.write(
          Buffer.concat([auth(0), message('K', backendKey), message('Z', Buffer.from('I'))])
        )
        socket.pipe(socket)
      })
    })
  )
  return { ...server, cancelled }
}

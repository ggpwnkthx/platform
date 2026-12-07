import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import tls from 'node:tls'
import { answer, auth, backendKey, challenge, cleartext, message, password } from './wire.ts'

let pem: Buffer | undefined
/**
 * The certificate the relay and the stand-in serve, with its key, in one PEM. It is made once,
 * by `openssl`, and it signs itself: whoever serves it is trusted by naming it as the authority.
 *
 * The key and the certificate are written to files of their own and read back, rather than
 * to the command's stdout: a child's stdout cannot be opened again for writing where it is
 * captured (`-keyout /dev/stdout`), and there openssl fails before it writes anything.
 */
export function certificate(): Buffer {
  if (pem) return pem
  const dir = mkdtempSync(join(tmpdir(), 'platform-relay-'))
  try {
    // openssl's own words are kept: without them a refusal says only that the command failed.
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
        join(dir, 'key.pem'),
        '-out',
        join(dir, 'cert.pem'),
      ],
      { stdio: ['ignore', 'ignore', 'pipe'] }
    )
    pem = Buffer.concat([readFileSync(join(dir, 'key.pem')), readFileSync(join(dir, 'cert.pem'))])
    return pem
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** A stand-in for PostgreSQL: TLS with the protocol's ALPN, on a port of its own. */
export async function listen(session: (socket: tls.TLSSocket) => void, alpn = true) {
  const server = tls.createServer(
    {
      cert: certificate(),
      key: certificate(),
      ...(alpn ? { ALPNProtocols: ['postgresql'] } : {}),
    },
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

/**
 * A managed PostgreSQL, as far as the relay sees it: it asks for a password in the clear and
 * takes the token as it, and the gateway it is reached through negotiates no ALPN. The session
 * opens for the one password it accepts, and echoes what it is sent afterwards.
 */
export async function passwordPostgres(token = 't') {
  return await listen(
    (socket) =>
      socket.once('data', (first: Buffer) => {
        socket.write(cleartext)
        socket.once('data', (response: Buffer) => {
          if (!first.includes('user\0reader\0') || !response.equals(password(token)))
            return socket.end(
              message('E', Buffer.from('SFATAL\0C28P01\0Mpassword authentication failed\0\0'))
            )
          socket.write(
            Buffer.concat([auth(0), message('K', backendKey), message('Z', Buffer.from('I'))])
          )
          socket.pipe(socket)
        })
      }),
    false
  )
}

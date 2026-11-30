import { connect, type TLSSocket } from 'node:tls'
import { isIP } from 'node:net'
import type { Settings } from './settings.ts'

/**
 * The upstream connection: verified TLS to PostgreSQL, with the protocol's own ALPN.
 *
 * The relay speaks PostgreSQL's protocol to PostgreSQL itself: it reads the startup packet,
 * answers the OAuth challenge, and carries the token on. So it speaks the protocol's ALPN,
 * and the certificate is checked.
 */
export function upstream(cfg: Settings): TLSSocket {
  // The name the certificate is checked against is the host's own name. An address is not a
  // name, and TLS does not accept one: the name is left out then, and the certificate is
  // checked against the address it was reached at.
  const name = isIP(cfg.host) ? undefined : cfg.host
  return connect({
    host: cfg.host,
    port: cfg.port,
    ...(name ? { servername: name } : {}),
    ca: cfg.ca,
    rejectUnauthorized: true,
    ALPNProtocols: ['postgresql'],
  })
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

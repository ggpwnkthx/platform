import { connect, type TLSSocket } from 'node:tls'
import { isIP } from 'node:net'
import type { Settings } from './settings.ts'

/** The protocol's own ALPN: PostgreSQL speaks it, and so does the relay to PostgreSQL. */
const ALPN = 'postgresql'

/** The upstream did not speak the protocol's ALPN, so it is not the database it claims. */
export class AlpnError extends Error {}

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
    ALPNProtocols: [ALPN],
  })
}

/**
 * The handshake, and the ALPN the protocol needs.
 *
 * The error listener is registered before the wait, so that a handshake that fails is seen
 * rather than thrown, and the ALPN is checked once the handshake is done: the certificate is
 * verified by then, and the protocol the upstream speaks is known.
 */
export function secure(socket: TLSSocket): Promise<void> {
  return new Promise((resolve, reject) => {
    socket.once('secureConnect', () => {
      if (socket.alpnProtocol !== ALPN) reject(new AlpnError('The upstream is not PostgreSQL'))
      else resolve()
    })
    socket.once('error', reject)
  })
}

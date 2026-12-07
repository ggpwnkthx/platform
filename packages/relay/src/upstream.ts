import { connect, type TLSSocket } from 'node:tls'
import { isIP } from 'node:net'
import { UpstreamError } from './protocol.ts'
import type { Settings } from './settings.ts'

/** The protocol's own ALPN: PostgreSQL speaks it, and so does the relay to PostgreSQL. */
const ALPN = 'postgresql'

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
 * The handshake, and the ALPN the protocol needs: an upstream that does not speak it is not
 * the database it claims to be. The ALPN is checked once the handshake is done: the
 * certificate is verified by then, and the protocol the upstream speaks is known. A deployment
 * that turns the check off — an endpoint whose gateway negotiates no ALPN — has the
 * certificate alone to go by.
 */
export function secure(socket: TLSSocket, alpn = true): Promise<void> {
  return new Promise((resolve, reject) => {
    socket.once('secureConnect', () => {
      if (alpn && socket.alpnProtocol !== ALPN) reject(new UpstreamError('alpn'))
      else resolve()
    })
    socket.once('error', reject)
  })
}

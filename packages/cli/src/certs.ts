import { execFileSync } from 'node:child_process'
import { existsSync, chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * The certificates the local stack serves itself with.
 *
 * The relay holds TLS for the browser now, and speaks TLS to PostgreSQL, so the local stack
 * needs a certificate of its own. It is a certificate the machine made for itself, and the
 * browser is told to trust the authority that signed it.
 */
export interface Certificates {
  /** The directory the certificates are in. */
  dir: string
  /** The authority that signed them: the browser is told to trust this. */
  ca: string
  /** The certificate the stack serves with. */
  cert: string
  /** The key that goes with it. */
  key: string
}

/**
 * The names the local stack answers on.
 *
 * The names are written out one by one: a wildcard covers one label only, and the stack's
 * own names are two.
 */
const NAMES = [
  'DNS:localhost',
  'DNS:idp.localhost',
  'DNS:api.localhost',
  'DNS:app.localhost',
  'DNS:db.localhost',
  'DNS:postgres',
  'DNS:relay',
  'DNS:dex',
  'IP:127.0.0.1',
]

/**
 * The local stack's certificates, made once and kept.
 *
 * They are a certificate the machine signed for itself: the browser asks to be told about
 * the authority, and the operator tells it once.
 */
export function certificates(dir: string): Certificates {
  const files = {
    ca: join(dir, 'ca.crt'),
    cert: join(dir, 'server.crt'),
    key: join(dir, 'server.key'),
  }
  const authority = join(dir, 'ca.key')
  if (!existsSync(files.cert) || !existsSync(files.key) || !existsSync(files.ca)) {
    mkdirSync(dir, { recursive: true })
    // The authority first: it signs the certificate, and it is what the browser is told.
    execFileSync(
      'openssl',
      [
        'req',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-days',
        '365',
        '-subj',
        '/CN=platform-local',
        '-addext',
        'basicConstraints=critical,CA:TRUE',
        '-keyout',
        authority,
        '-out',
        files.ca,
      ],
      { stdio: 'ignore' }
    )
    // Then the certificate, for the names the stack answers on, signed by that authority.
    const request = join(dir, 'server.csr')
    execFileSync(
      'openssl',
      [
        'req',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-subj',
        '/CN=localhost',
        '-addext',
        `subjectAltName=${NAMES.join(',')}`,
        '-keyout',
        files.key,
        '-out',
        request,
      ],
      { stdio: 'ignore' }
    )
    // The names the certificate carries are written down, so the signing reads them.
    const extension = join(dir, 'server.ext')
    writeFileSync(
      extension,
      `basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\nsubjectAltName=${NAMES.join(',')}\n`
    )
    execFileSync(
      'openssl',
      [
        'x509',
        '-req',
        '-in',
        request,
        '-CA',
        files.ca,
        '-CAkey',
        authority,
        '-CAcreateserial',
        '-out',
        files.cert,
        '-days',
        '365',
        '-extfile',
        extension,
      ],
      { stdio: 'ignore' }
    )
    // The keys are read by containers that run as another user, and by the browser's trust
    // store: they are readable, and the directory they are in is not.
    chmodSync(files.key, 0o644)
    chmodSync(authority, 0o600)
    chmodSync(dir, 0o755)
  }
  return {
    dir,
    ca: readFileSync(files.ca, 'utf8'),
    cert: readFileSync(files.cert, 'utf8'),
    key: readFileSync(files.key, 'utf8'),
  }
}

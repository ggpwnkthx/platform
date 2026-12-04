/**
 * `bun run dev:terminal`: the two servers the page talks to, in one process. @platform/auth
 * is the issuer the person signs in at, and @platform/relay carries their PostgreSQL session
 * from the browser. The README follows this file and page.ts.
 */
import { createApp } from '@platform/auth'
import { parseConfig } from '@platform/auth/config'
import { Storage } from '@platform/auth/storage'
import { settings, startRelay } from '@platform/relay'
import {
  clientId,
  database,
  issuer,
  origin,
  postgresPort,
  relay,
  relayPort,
  role,
  sitePort,
} from './config.ts'
import page from './index.html'
import { startPostgres } from './postgres.ts'

const password = 'platform'
// The scaffolding: a PostgreSQL that trusts the issuer, and a certificate for localhost.
const { ca, cert, key } = await startPostgres()

// The issuer, @platform/auth.
const config = parseConfig({
  // What tokens carry as `iss`. Its path, /oidc, comes before every endpoint.
  issuer,
  // The signing key is kept here: in memory, so every start makes a new one.
  storage: { type: 'memory' },
  // The issuer draws no page. It sends the browser to this one, with `#i=<handle>`.
  frontend: { site: origin, path: '/' },
  // The page is a public client: no secret, PKCE, and one address a code may be sent to.
  staticClients: [{ id: clientId, public: true, redirectURIs: [`${origin}/`] }],
  // One account with a password. Its email is the claim that names the PostgreSQL role.
  enablePasswordDB: true,
  staticPasswords: [{ email: role, hash: await Bun.password.hash(password, 'bcrypt') }],
})
const app = await createApp(config, await Storage.open(config.storage))
// The issuer has no listener of its own: `app.fetch` answers a request. The page's listener
// serves the page, bundling the script it names, and hands the issuer every other request.
Bun.serve({
  hostname: '127.0.0.1',
  port: sitePort,
  tls: { cert: Bun.file(cert), key: Bun.file(key) },
  routes: { '/': page },
  fetch: app.fetch,
})

// The relay, @platform/relay, on a listener of its own. `settings` takes what `bun run relay`
// reads from its environment, so every value is a string.
startRelay(
  settings({
    // The page's exact origin. A WebSocket from any other is refused.
    RELAY_ORIGINS: origin,
    // The relay's own listener, which is always TLS.
    RELAY_PORT: `${relayPort}`,
    RELAY_TLS_CERT: cert,
    RELAY_TLS_KEY: key,
    // The one database a session may open. PGHOST is a name in PostgreSQL's certificate,
    // and PGSSLROOTCERT the CA that signed it.
    PGHOST: 'localhost',
    PGPORT: `${postgresPort}`,
    PGDATABASE: database,
    PGSSLROOTCERT: ca,
    // Without this the relay also serves its metrics, on 127.0.0.1:9091.
    RELAY_METRICS_BIND: 'off',
  })
)

console.log(`
Open both, and accept the browser's warning about the certificate at each:

  https://${relay}/health   the relay, which answers ok
  ${origin}/         the page: sign in as ${role}, password ${password}

Ctrl+C stops the servers and removes the database.
`)

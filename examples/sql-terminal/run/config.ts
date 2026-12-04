/**
 * The names and addresses of the example. The launcher reads them all, the site's build the
 * ones it publishes, and the issuer's configuration the ones it must know.
 */

/** The site's own port: the files are served here, over TLS. */
export const sitePort = 5443
/** The issuer's port: it is a service of its own, and the browser reaches it here. */
export const issuerPort = 5445
/** The relay's port: the browser opens its session here. */
export const relayPort = 5444
/** PostgreSQL's port on the host: the container shares the host's network. */
export const postgresPort = 55432

/** The site's origin: where the files are, and the one origin the relay admits. */
export const origin = `https://localhost:${sitePort}`
/** The issuer, exactly as its tokens carry it and as PostgreSQL is told it. */
export const issuer = `http://localhost:${issuerPort}`
/** The relay's address: the site opens a WebSocket here, on the relay's one path. */
export const relay = `wss://localhost:${relayPort}/pg`

/** The name the site is registered under at the issuer. */
export const clientId = 'sql-terminal'
/** The one database a session may open. */
export const database = 'terminal'
/** The one person: their account at the issuer, and the PostgreSQL role of the same name. */
export const role = 'terminal@example.test'
/** That account's password. */
export const password = 'platform'

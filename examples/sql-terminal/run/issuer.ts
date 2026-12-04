import { clientId, issuer, issuerPort, origin, password, role } from './config.ts'

/**
 * The issuer's configuration, read by the issuer itself:
 * `bun packages/auth/src/main.ts serve examples/sql-terminal/issuer.ts`.
 *
 * The issuer is a service of its own. It signs people in, and hands out the tokens that
 * PostgreSQL accepts as logins. It draws no page of its own: the browser is sent to the
 * site's own sign-in page (`frontend.site` and `frontend.path`), and that page asks the
 * issuer what to draw.
 */
export default async function configuration() {
  return {
    // Exactly what the tokens carry as `iss`, and what PostgreSQL is told to trust.
    issuer,
    // The signing key is kept here: in SQLite, so that it outlives a restart.
    storage: { type: 'sqlite3', config: { file: process.env.AUTH_STORAGE_FILE ?? ':memory:' } },
    web: {
      // The issuer's own listener. It has no TLS of its own: a deployment terminates it in front.
      http: `0.0.0.0:${issuerPort}`,
      // The site's origin, which may ask the issuer for its discovery document and for a token.
      allowedOrigins: [origin],
    },
    frontend: {
      // The pages are the site's own: the browser is sent there to be shown something.
      site: origin,
      path: '/sign-in/',
    },
    // The site is a public client: no secret, PKCE, and one address a code may be sent to.
    staticClients: [{ id: clientId, public: true, redirectURIs: [`${origin}/`] }],
    // One account with a password. Its email is the claim that names the PostgreSQL role.
    enablePasswordDB: true,
    staticPasswords: [{ email: role, hash: await Bun.password.hash(password, 'bcrypt') }],
  }
}

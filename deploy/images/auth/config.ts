/**
 * The platform's issuer (packages/auth): the one issuer PostgreSQL trusts. Every upstream
 * sign-in system is a connector here, and whichever one a person uses, the token PostgreSQL
 * receives comes from this issuer.
 *
 * The issuer reads this module as its configuration (`platform-auth serve config.ts`), and its
 * values come from the environment. The Compose stack's `auth` image carries it at
 * /etc/auth/config.ts, beside the site (see deploy/images/Dockerfile's `auth`), and `bun run dev`
 * runs the same image with PostgreSQL storage.
 *
 *   AUTH_ISSUER             The issuer, exactly as tokens carry it. Required.
 *   AUTH_HTTP_PORT          Its port. Default: 5556.
 *   PLATFORM_PUBLIC_ORIGIN  The site's origin: the interface's redirect and CORS origin.
 *   AUTH_TOKEN_LIFETIME     How long a token is a login. Default: 1h.
 *   AUTH_REFRESH_LIFETIME   How long a refresh token may renew the token it was given
 *                            with. Default: 168h (7 days).
 *   AUTH_STORAGE_FILE       SQLite storage. Default: /var/lib/auth/auth.db.
 *   AUTH_POSTGRES_HOST      PostgreSQL storage instead: a host, or a socket's directory.
 *   AUTH_POSTGRES_DATABASE  Its database (default: platform), AUTH_POSTGRES_USER its role
 *                           (default: auth); AUTH_POSTGRES_PASSWORD, AUTH_POSTGRES_SSLMODE.
 *   AUTH_PASSWORD_DB        1: accounts with a password, from the `passwords` table.
 *   AUTH_LOCAL_ADMIN        1: the break-glass administrator, AUTH_ADMIN_EMAIL, with the
 *                           bcrypt hash AUTH_ADMIN_HASH. It turns the password accounts on.
 *   AUTH_PAGES_PATH         The path of the sign-in page on the site's address. Default: /sign-in/.
 *   AUTH_TRUSTED_PROXIES    The proxies in front of the issuer, comma-separated, whose
 *                           X-Forwarded-For names the address failed sign-ins are counted and
 *                           logged by. Default: 127.0.0.1,::1, the edge on the Compose stack.
 *
 * The sign-in pages are the site's own: the site builds them (@platform/ui) into
 * <site>/.dist/sign-in, and the issuer sends the browser there (`frontend.site` and
 * `frontend.path`) and is asked there for the state of the page. The pages are given the
 * site's address (`extra.site`) and, with the local administrator, `admin`, the address the
 * password form opens with.
 */
const env = (name: string, fallback = '') => process.env[name] || fallback
const on = (name: string) => ['1', 'true', 'yes'].includes(env(name).toLowerCase())

export default function configuration() {
  const issuer = env('AUTH_ISSUER')
  if (!issuer) throw new Error('Set AUTH_ISSUER to the issuer, as tokens are to carry it.')
  const origin = env('PLATFORM_PUBLIC_ORIGIN', 'http://localhost:8080')
  const localAdmin = on('AUTH_LOCAL_ADMIN')
  const adminEmail = env('AUTH_ADMIN_EMAIL', 'admin@localhost')

  const postgres = env('AUTH_POSTGRES_HOST')
  return {
    issuer,
    storage: postgres
      ? {
          type: 'postgres',
          config: {
            host: postgres,
            port: Number(env('AUTH_POSTGRES_PORT', '5432')),
            database: env('AUTH_POSTGRES_DATABASE', 'platform'),
            user: env('AUTH_POSTGRES_USER', 'auth'),
            password: env('AUTH_POSTGRES_PASSWORD'),
            ssl: { mode: env('AUTH_POSTGRES_SSLMODE', 'verify-full') },
          },
        }
      : { type: 'sqlite3', config: { file: env('AUTH_STORAGE_FILE', '/var/lib/auth/auth.db') } },
    web: {
      http: `0.0.0.0:${env('AUTH_HTTP_PORT', '5556')}`,
      // The interface exchanges its authorization code from the browser.
      allowedOrigins: [origin],
      trustedProxies: env('AUTH_TRUSTED_PROXIES', '127.0.0.1,::1')
        .split(',')
        .map((a) => a.trim())
        .filter(Boolean),
    },
    frontend: {
      // The pages are the site's own: where the browser is sent to be shown something.
      site: origin,
      path: env('AUTH_PAGES_PATH', '/sign-in/'),
      extra: localAdmin ? { admin: adminEmail } : {},
    },
    expiry: {
      // A token is a login until it expires: REVOKE and NOLOGIN act at once, removal upstream
      // does not. Keep this as short as people will tolerate signing in again.
      idTokens: env('AUTH_TOKEN_LIFETIME', '1h'),
      deviceRequests: '5m',
      // The refresh token renews the token without the person's connector being asked
      // again, so a reader stays signed in while they work. It is good once: every use
      // gives another one, and the person's own tokens end when a used one is seen again.
      refreshTokens: env('AUTH_REFRESH_LIFETIME', '168h'),
    },
    staticClients: [
      // The interface: a public client, authorization code with PKCE.
      {
        id: 'platform-console',
        name: 'Platform console',
        public: true,
        redirectURIs: [`${origin}/`],
      },
      // psql and other libpq 18 clients: a public client, device authorization.
      { id: 'platform-psql', name: 'psql', public: true },
    ],
    // Upstream sign-in systems. The claim PostgreSQL matches against a role name is the email
    // a connector reports, so only add connectors you trust to vouch for every address they
    // return. With PostgreSQL storage they are rows of the `identity.providers` view
    // (deploy/images/auth/manage.sql); here they are written as, for example:
    //
    //   connectors: [{
    //     type: 'oidc', id: 'corporate', name: 'Corporate SSO',
    //     config: {
    //       issuer: 'https://login.example.com',
    //       clientID: '$CORPORATE_CLIENT_ID', clientSecret: '$CORPORATE_CLIENT_SECRET',
    //       redirectURI: `${issuer}/callback`,
    //     },
    //   }],
    //
    // Accounts with a password. The local administrator is the break-glass account: the
    // person who installs the database and gets in when nothing else does. Every other
    // account comes from a connector, or, with AUTH_PASSWORD_DB, the `passwords` table.
    enablePasswordDB: localAdmin || on('AUTH_PASSWORD_DB'),
    staticPasswords: localAdmin
      ? [
          {
            email: adminEmail,
            username: 'admin',
            userID: '4c8f6f0e-0001-4a51-9d4e-a3a1f0c0a001',
            hashFromEnv: 'AUTH_ADMIN_HASH',
          },
        ]
      : [],
  }
}

# Operations

A published deployment needs a static HTTPS site, a Bun relay, a PostgreSQL server
with TLS and an OAuth validator, and an OAuth issuer: the platform's own, [`packages/auth`](../packages/auth/README.md),
or any OpenID Connect issuer PostgreSQL's validator accepts. For a self-contained
local example, use the [quick start](../README.md#try-the-example).

This page describes the deployment contract. The full stack, including networking
and issuer integration, has to be verified in the target environment. See
[validation](validation.md) for the automated coverage.

## Install the database

Use PostgreSQL 18 or newer with `btree_gist` available. A site may need more: the
Campaigns example creates PostGIS, which the [PostgreSQL image](../deploy/postgres/Dockerfile)
carries. Before running the installer,
confirm the target and server version with a cluster administrator connection. The
examples assume the dedicated empty database is named `platform`.

1. Check the target and extension availability.

   ```bash
   psql -d platform -c 'SELECT current_database(), version();' \
     -c "SELECT name FROM pg_available_extensions WHERE name = 'btree_gist';"
   ```

2. From the repository root, run the migration once as the cluster administrator.
   The migration creates or validates reserved cluster roles and changes privileges
   on the target database.

   ```bash
   psql -d platform -1 -v ON_ERROR_STOP=1 -f packages/core/migrations/0001_platform.sql
   ```

   A failure rolls back the transaction. The installer initializes a dedicated empty
   database: it refuses a database that already has a `platform` schema. A successful
   installation has no down migration.

3. Verify the marker, then [apply the site's SQL](sql.md) if needed.

   ```bash
   psql -d platform -c 'SELECT version FROM platform.installation;'
   ```

   The interface expects `0.5.1`. For a deployment without site SQL, the optional
   [administrator bootstrap](../deploy/sql/administrator.sql) grants the specified
   login role role-management privileges, Platform administration, and database
   `CREATE`. Review those privileges before applying it as the cluster administrator.

   ```bash
   PGOPTIONS='-c deployment.admin=operator@example.com' \
     psql -d platform -1 -v ON_ERROR_STOP=1 -f deploy/sql/administrator.sql
   ```

   Substitute your operator's identity. To undo a successful bootstrap, revoke
   the privileges added by the script and remove `CREATEROLE` if the role did not
   already hold it.

## Upgrade the database

An installation is one version: `platform.installation` holds it, and the interface refuses
a database of another version, so an upgrade is the migration of a new version followed by
the publication of the interface built for it.

1. Take a logical backup, as [below](#database-checks-and-recovery). A migration has no
   down path, as the installation has none.
2. Apply the migration of the new version in one transaction, as the cluster administrator.
   It is a numbered file beside the first, `packages/core/migrations/0002_….sql` and after,
   and it raises the version the marker holds:

   ```bash
   psql -d platform -1 -v ON_ERROR_STOP=1 -f packages/core/migrations/0002_example.sql
   ```

3. Publish the interface of that version. Until it is published, readers see the refusal
   that says the database is newer than the interface, and nothing is written.

Version 0.5.1 is the first version with a migration, so there is nothing to upgrade from
yet: `0001_platform.sql` installs, and it is not applied twice.

## Configure PostgreSQL and the issuer

- Configure PostgreSQL for direct TLS with a certificate valid for the host the relay
  connects to. Use a server-side OAuth validator and restrict the applicable
  `pg_hba.conf` rules by database, network, and role. Use `hostssl` for token logins.
- Bound what a session may run. The shipped image sets `statement_timeout` and
  `idle_in_transaction_session_timeout` for the whole server from
  `PLATFORM_STATEMENT_TIMEOUT` (15s by default); on another server set them as the
  deployment's own defaults. They are defaults, not walls: a role that runs its own SQL
  may raise its own, as on any PostgreSQL server. What bounds a session whatever it runs is
  the relay's lifetime and session limits, so set those for the load the server should carry.
- Use the same issuer URL and identity claim in the browser and PostgreSQL validator
  configuration. Both the browser and the validator need to reach the issuer.
  Register a public browser client, normally `platform-console`, with the exact
  redirect URL `https://<site-host>/`. Allow the site's origin in the issuer's
  browser CORS settings. The browser uses authorization code with PKCE.
- Create a PostgreSQL LOGIN role whose name matches each authorized identity claim,
  normally an email address. Grant membership in `platform_users` directly or
  through a group so the interface can read Platform's catalog and helpers. Assign
  the application privileges separately. Keep the cluster's administrative
  connection separate from the relay.
- If operators use `psql` with OAuth, configure a separate device-flow client and
  libpq with OAuth support. This connects directly to PostgreSQL.

The [PostgreSQL image source](../deploy/postgres/Dockerfile) adds a pinned OAuth
validator. Its [entrypoint](../deploy/postgres/entrypoint.sh) shows the accepted
configuration variables. The [issuer's configuration](../deploy/auth/config.ts) shows
the browser and device client definitions. Supply a trusted connector configuration
for a production issuer: see [the issuer's README](../packages/auth/README.md). If the
proxy in front of the issuer does not reach it over the loopback, name its address in
`AUTH_TRUSTED_PROXIES`, or every failed sign-in is counted against the proxy and one
person's mistakes lock everyone out. For a private issuer CA, mount its certificate
and set `PLATFORM_OIDC_CA` on the PostgreSQL image. The image defaults to `hostssl`.
If you opt into a network superuser through `PLATFORM_ADMIN`, the image requires
an explicit `PLATFORM_ADMIN_FROM` allowlist.

## Run the relay

Set the required environment variables, then run `bun run relay` from the
repository root. The Bun process serves TLS itself. If a proxy is involved, configure
it to carry WebSocket traffic to the relay's TLS listener. The address limit uses
the IP the relay sees.

| Variable                                               | Purpose                                                                                                                                                                                                                                  |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PGHOST`, `PGDATABASE`                                 | Required upstream host and allowed database.                                                                                                                                                                                             |
| `PGPORT`                                               | Upstream port. Defaults to `5432`.                                                                                                                                                                                                       |
| `PGSSLROOTCERT`                                        | Optional CA file for the upstream certificate. Otherwise the runtime trust store applies.                                                                                                                                                |
| `RELAY_ORIGINS`                                        | Required comma-separated exact HTTPS origins, with no paths or trailing slashes.                                                                                                                                                         |
| `RELAY_TLS_CERT`, `RELAY_TLS_KEY`                      | Required PEM file paths for the relay listener.                                                                                                                                                                                          |
| `RELAY_BIND`, `RELAY_PORT`                             | Listener address and port. Default to `127.0.0.1` and `8081`.                                                                                                                                                                            |
| `RELAY_MAX_SESSIONS`, `RELAY_PER_IP`, `RELAY_PER_ROLE` | Session caps. Default to `32`, `8`, and `4`.                                                                                                                                                                                             |
| `RELAY_MAX_LOGGING_IN`                                 | Sessions that may be logging in at once, before the database has accepted a token. Defaults to `8`. A session that opens and never answers the challenge holds a slot for as long as it may log in, so these have a budget of their own. |
| `RELAY_LOGIN_SECONDS`                                  | How long a session may take to log in. Defaults to `10`. A shorter window holds a login slot for less time, which is what keeps a client that opens sessions and never signs them in from keeping everybody else out.                    |
| `RELAY_UPGRADES_PER_IP`                                | Upgrade attempts one address may make in a second. Defaults to `32`. Each address has its own.                                                                                                                                           |
| `RELAY_SESSION_SECONDS`                                | Maximum session lifetime. Defaults to `900` seconds. A valid token expiry can shorten it.                                                                                                                                                |
| `RELAY_ALLOWED_ROLES`                                  | Optional comma-separated list of permitted login roles.                                                                                                                                                                                  |
| `RELAY_METRICS_BIND`, `RELAY_METRICS_PORT`             | Private HTTP listener. Defaults to `127.0.0.1:9091`. Set the bind to `off` to disable it.                                                                                                                                                |
| `RELAY_LOG_LEVEL`                                      | Set `off` to suppress logs. Defaults to `info`.                                                                                                                                                                                          |

The metrics listener's `/health` reports that the process is serving requests.
Its `/metrics` endpoint is for Prometheus. Verify upstream connectivity and
authorization with a browser sign-in and a query as an ordinary account.

## Publish the site

Build the site with its issuer, relay, and database settings. Serve the generated
files and headers together at the root of its HTTPS origin. See
[static hosting](../deploy/cdn/README.md) for build variables and checks. For a
hosting rollback, restore the previous matching artifact, runtime configuration,
and response headers.

## Deployment assets

### Local Compose stack

The [Compose file](../deploy/compose/compose.yaml) runs Campaigns with PostgreSQL,
the platform's issuer, Traefik, the relay, and the built site. It binds published ports
to loopback. The sign-in pages are the site's own: Campaigns' site build writes them, in the
interface's look, and the issuer sends the browser to them: see
[the sign-in pages](../examples/campaigns/README.md#the-sign-in-pages).
Use a fresh Compose volume for initialization. The stack applies the migration and
site SQL in one transaction when it initializes the PostgreSQL data directory.

1. With Docker Compose, Bun, and OpenSSL available, generate local certificates
   from the repository root. Trust the generated `ca.crt` in your development
   browser. The local relay, edge, and database share a disposable certificate.

   ```bash
   sh deploy/compose/certs.sh
   ```

2. In Bash, choose a password for the issuer's local account and export its bcrypt
   hash for Compose. Use a disposable password.

   ```bash
   read -rs -p 'Local sign-in password: ' local_password
   export AUTH_ADMIN_HASH
   AUTH_ADMIN_HASH=$(LOCAL_PASSWORD="$local_password" bun -e \
     'console.log(await Bun.password.hash(process.env.LOCAL_PASSWORD, "bcrypt"))')
   unset local_password
   docker compose -f deploy/compose/compose.yaml up -d --build --wait
   ```

3. Open `https://app.localhost:4433/` and sign in as `admin@example.test` with your
   local password. The PostgreSQL role is the Campaigns administrator.
   Use `docker compose -f deploy/compose/compose.yaml down` to stop the stack
   and preserve its data. Removing volumes also removes that data.

### Kubernetes relay

Build and publish the root Dockerfile's `relay` target. Render the environment
placeholders in [the deployment](../deploy/k8s/deployment.yaml) and
[the Gateway](../deploy/k8s/gateway.yaml) before applying them. Supply an existing
namespace, an image reference, and a GatewayClass with Gateway API v1.5 or newer
and TLSRoute passthrough support. The relay's Secret needs `tls.crt`, `tls.key`,
and `pg-ca.crt`. The relay certificate must cover `RELAY_HOST`. Set the site's
relay URL to that host's `wss://` endpoint on `/pg` and set the deployment's
`ORIGIN` to the site's exact HTTPS origin. Verify the route is accepted and
programmed, then test an ordinary login. When the gateway proxies TCP, the relay
counts the gateway as the peer. Use PostgreSQL role limits for caps across pods.

### Database checks and recovery

The optional [DDL guard](../deploy/sql/guard.sql) protects row security and the
history triggers from changes by ordinary table owners. Install it as cluster
superuser after the migration. Review [catalog hardening](../deploy/sql/harden.sql)
separately because its shared-catalog permissions affect the cluster. The
[doctor script](../deploy/sql/doctor.sql) checks the deployment. The
[restore script](../deploy/sql/restore.sql) removes the optional guard and puts
public catalog read permissions back.

For logical backups, include the application schemas with Platform's schema
and retain the PostgreSQL roles needed to restore ownership and grants. Verify
row history and permissions in a restored database before relying on a backup.
The current installation stores relation names in logical backups. A database
initialized with the previous experimental OID-only history layout needs an
explicit history migration before a logical restore can preserve that history.

## Revoking sign-in

A person's access ends in two places, and both have to be closed.

1. **The database.** Use an administrative connection to set the target role to `NOLOGIN` and
   terminate its current sessions. `NOLOGIN` prevents new database logins. Termination
   interrupts in-flight work and rolls back unfinished transactions.

   ```sql
   ALTER ROLE "alice@example.com" NOLOGIN;
   SELECT pg_terminate_backend(pid)
   FROM pg_stat_activity
   WHERE usename = 'alice@example.com';
   ```

   If access is intentionally restored, verify its memberships and set the role back
   to `LOGIN`. Terminated sessions need to reconnect.

2. **The issuer.** `NOLOGIN` refuses every new login, but it does not end the sign-in the
   person holds: the issuer renews their token from the refresh token it keeps, without asking
   their provider again, for as long as that token lives (`AUTH_REFRESH_LIFETIME`, a week by
   default). Taking a person out of their provider therefore does not end their access here
   either — it ends when the refresh token does, or when an administrator ends it. Where the
   issuer's storage is PostgreSQL, [`deploy/auth/manage.sql`](../deploy/auth/manage.sql)
   gives the members of `auth_admins` the means:

   ```sql
   SELECT identity.end_sessions('alice@example.com');
   ```

   It deletes every refresh token of that person and answers how many there were. The token a
   browser holds now is good until it expires (`AUTH_TOKEN_LIFETIME`, an hour by default), so
   do both steps: the role stops it at once, and the tokens stop it from coming back. Shorten
   `AUTH_REFRESH_LIFETIME` to bound how long an unclosed sign-in can last.

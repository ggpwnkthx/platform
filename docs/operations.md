# Operations

A published deployment needs a static HTTPS site, a Bun relay, a PostgreSQL server
with TLS, and an OAuth issuer: the platform's own, [`packages/auth`](../packages/auth/README.md),
or any OpenID Connect issuer PostgreSQL's validator accepts.
For a self-contained local example, use the [quick start](../README.md#try-the-example).

This page describes the deployment contract. The full stack, including networking
and issuer integration, has to be verified in the target environment. See
[validation](validation.md) for the automated coverage.

## Install the database

Use PostgreSQL 18 or newer with `btree_gist` available. A site may need more: the
Campaigns example creates PostGIS, which the [PostgreSQL image](../deploy/images/postgres/Dockerfile)
carries. Before running the installer,
confirm the target and server version with a cluster administrator connection. The
examples assume the dedicated empty database is named `platform`.

1. Check the target and extension availability.

   ```bash
   psql -d platform -c 'SELECT current_database(), version();' \
     -c "SELECT name FROM pg_available_extensions WHERE name = 'btree_gist';"
   ```

2. From the repository root, run the installer once as the cluster administrator. It creates
   or validates reserved cluster roles and changes privileges on the target database.

   ```bash
   psql -d platform -1 -v ON_ERROR_STOP=1 -f packages/core/install/platform.sql
   ```

   A failure rolls back the transaction. The installer initializes a dedicated empty
   database: it refuses a database that already has a `platform` schema. A successful
   installation has no down migration.

3. Verify the marker, then [apply the site's SQL](sql.md) if needed.

   ```bash
   psql -d platform -c 'SELECT version FROM platform.installation;'
   ```

   The interface expects `0.10.0`. For a deployment without site SQL, the optional
   [administrator bootstrap](../deploy/images/postgres/sql/administrator.sql) grants the specified
   login role role-management privileges, Platform administration, and database
   `CREATE`. Review those privileges before applying it as the cluster administrator.

   ```bash
   PGOPTIONS='-c deployment.admin=operator@example.com' \
     psql -d platform -1 -v ON_ERROR_STOP=1 -f deploy/images/postgres/sql/administrator.sql
   ```

   Substitute your operator's identity. To undo a successful bootstrap, revoke
   the privileges added by the script and remove `CREATEROLE` if the role did not
   already hold it.

## Upgrade the database

An installation is one version: `platform.installation` holds it, and the interface refuses
a database of another version. The repository holds one installer, `platform.sql`, which
installs that version in a new database; it raises no existing installation, and refuses a
database that already has a `platform` schema.

1. Take a logical backup, as [below](#database-checks-and-recovery). An installation has no
   down path.
2. Install the new version in a new dedicated database, as the cluster administrator, and
   [apply the site's SQL](sql.md) to it again.
3. Move the site's data to the new database, and publish the interface of that version.

The numbered migrations that raised an installation of 0.5.1, 0.6.0, 0.7.0, 0.8.0 or 0.9.0 to
the next version — `0001_platform.sql` to `0006_jobs.sql` — are in the repository's history
(`git log --diff-filter=D -- packages/core/migrations`), not in the tree. A deployment that
still runs one of those versions and cannot be reinstalled takes them from there, in order,
each in one transaction as the cluster administrator, and stops at the version its interface
expects.

What the installer makes, in the order it makes it: the reserved roles; the platform's own
schema, with its marker, the versions every row keeps and the functions that make a table;
the answers it gives about the caller's own roles; metadata; the workflow — the edges
PostgreSQL records between objects, the edges a person declares for a routine, and the
layouts of the graph; `platform.settings`, what each person has chosen for themself, read
and written by that login alone; `platform.dashboards`, the pages a person builds out of the
tables they may read and shares with whom PostgreSQL says, a card of words among them; and
the jobs — the handlers that claim work outside PostgreSQL, the pipelines that order it, the
runs that are started, the queue that holds a step until a handler takes it, and the
attempts that are kept of what each did.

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

The [PostgreSQL image source](../deploy/images/postgres/Dockerfile) adds a pinned OAuth
validator and, preloaded unless the deployment says otherwise,
[pg_cron](#schedule-jobs).
Its [entrypoint](../deploy/images/postgres/entrypoint.sh) shows the accepted
configuration variables. The [issuer's configuration](../deploy/images/auth/config.ts) shows
the browser and device client definitions. Supply a trusted connector configuration
for a production issuer: see [the issuer's README](../packages/auth/README.md). If the
proxy in front of the issuer does not reach it over the loopback, name its address in
`AUTH_TRUSTED_PROXIES`, or every failed sign-in is counted against the proxy and one
person's mistakes lock everyone out. For a private issuer CA, mount its certificate
and set `PLATFORM_OIDC_CA` on the PostgreSQL image. The image defaults to `hostssl`.
If you opt into a network superuser through `PLATFORM_ADMIN`, the image requires
an explicit `PLATFORM_ADMIN_FROM` allowlist.

## Schedule jobs

A deployment has PostgreSQL run SQL on a schedule of its own, with
[pg_cron](https://github.com/citusdata/pg_cron). A job is a schedule and a command kept in
`cron.job`, which the server itself runs as the role that scheduled it — so that role's grants,
row policies, stamps and row history apply to it as they do to anything else that role does.
No part of Platform needs a job, and a site whose SQL schedules one schedules nothing in the
development build, where PostgreSQL runs in the page.

The [PostgreSQL image](../deploy/images/postgres/Dockerfile) carries pg_cron and preloads it; the
Compose stack and `bun run dev` apply [the scheduler script](../deploy/images/postgres/sql/pg_cron.sql) after the
installer. A deployment made with them schedules jobs from the start. `PLATFORM_PG_CRON=0` starts
the server without it: no library is loaded, nothing is scheduled, and the script is not applied.

1. Preload it, on a server of your own. The image does this itself: the jobs are kept in
   `POSTGRES_DB`, they run as background workers (the network admits tokens alone, and no login
   has a password, so a job cannot open a connection of its own), no job may run as a superuser,
   and five may run at once. Schedules are read in GMT; pass `-c cron.timezone=Europe/Paris` in
   the container's command to say otherwise. These are settings of the server itself, so it takes
   a restart. On another server, set `shared_preload_libraries = 'pg_cron'`,
   `cron.database_name`, `cron.use_background_workers = on` and
   `cron.enable_superuser_jobs = off` in its configuration.

2. Make the extension, in that database, as the cluster superuser.

   ```bash
   psql -d platform -1 -v ON_ERROR_STOP=1 -f deploy/images/postgres/sql/pg_cron.sql
   ```

   The script creates `platform_jobs`, an unprivileged NOLOGIN group for the roles whose work is
   scheduled, grants it and `platform_admins` the scheduler's functions and a read of its tables,
   and takes them away from everyone else. Run it again whenever: it leaves what it finds as it
   is. `DROP EXTENSION pg_cron` takes it away, and the jobs with it.

3. Schedule. Grant `platform_jobs` to a role, or to a group its members are in, and that role
   schedules its own jobs — by name, so that the schedule may live in the site's SQL and be
   applied again without making a second job.

   ```sql
   GRANT platform_jobs TO campaigns_owners;
   SET ROLE campaigns_owners;
   SELECT cron.schedule('nightly analyze', '23 4 * * *', 'ANALYZE campaigns.objectives');
   ```

   A job that must run as a role other than the one scheduling it — a schema's owner group, or
   the issuer's `auth` — is scheduled by the superuser with `cron.schedule_in_database(…)`, which
   takes the database and the role as arguments.

4. Check it. [The doctor script](../deploy/images/postgres/sql/doctor.sql) reports a server that lets a job run as
   a superuser, one whose jobs would open a connection the authentication rules refuse, a job
   owned by a role that row security does not hold, and a `cron.job_run_details` that has grown
   large. A new deployment is tried with a job of its own:

   ```sql
   SELECT cron.schedule('smoke', '10 seconds', 'SELECT 1');
   SELECT jobid, status, start_time, return_message FROM cron.job_run_details ORDER BY start_time DESC LIMIT 5;
   ```

What bounds a job, and what it does not:

- **One database per cluster.** pg_cron keeps its jobs in `cron.database_name` and the extension
  may be created in that database alone. A cluster with several Platform databases schedules
  jobs in one of them; a job for another is scheduled by the superuser, in the first.
- **The statement timeout applies.** A job runs under the server's `statement_timeout`
  (`PLATFORM_STATEMENT_TIMEOUT`, 15 seconds by default), as any session does. A job that needs
  longer begins with its own: `SET statement_timeout = '10min'; ANALYZE …`.
- **The relay's limits do not apply.** A job is not a relay session: `cron.max_running_jobs` and
  the server's worker processes are what bound it. A job that is still running when its next
  minute comes is not started again.
- **Row history grows.** A job's writes are stamped and versioned like anyone's, and the history
  of what it deletes is kept. A job that prunes on a schedule is what keeps that history from
  growing without end.
- **`cron.job_run_details` grows.** Every run of every job adds a row. A role may delete its own
  runs (`deploy/images/postgres/sql/pg_cron.sql` grants it), and nobody's else: a role that schedules a job
  prunes its own, in the same schedule or another.
- **A standby runs nothing.** pg_cron does not run jobs on a hot standby, and starts when one is
  promoted: a failover may run a job that the old primary ran as well, so a job's command is
  written to be done twice without harm.
- **A dump carries the jobs.** pg_cron registers its tables for dumping, so a logical backup and
  restore keeps the schedules. They name their database and role, so a restore into a database
  or a cluster with other names needs its schedules applied afresh — one more reason to keep
  them in SQL.
- **A managed service differs.** A hosted PostgreSQL that offers pg_cron may not let the server
  preload libraries or run jobs as background workers; there, follow the service's own
  instructions for the first step, and apply the second and third as they are here.

## Hand work to external handlers

A deployment may hand work to processes outside PostgreSQL. A _handler_ is such a process,
registered by name; a _pipeline_ is steps in an order, each naming the handler that does it; a
_run_ is one start of a pipeline; and a _job_ is one step of a run, kept in
`platform.job_queue` until a handler claims it. The database keeps the queue, the claims and
what each attempt did; the handler does the work as a role of its own, so that role's grants,
row policies, stamps and row history apply to what it writes as they do to a session's. The
installer makes all of it: no extension, and nothing preloaded.

1. Make the group whose members run handlers, as the cluster superuser or the administrator of
   a managed server. [The script](../deploy/images/postgres/sql/handlers.sql) creates `platform_handlers`, an
   unprivileged NOLOGIN group, and checks that it is one.

   ```bash
   psql -d platform -1 -v ON_ERROR_STOP=1 -f deploy/images/postgres/sql/handlers.sql
   ```

2. Make a role for each handler, and give it the rights its work needs. A handler connects to
   PostgreSQL directly over TLS, as psql does — not through the relay, which serves the
   browser — so its `pg_hba.conf` rule is a `hostssl` rule for that role, and it signs in with
   a token the issuer gives it.

   ```sql
   CREATE ROLE geocoder_worker LOGIN;
   GRANT platform_users, platform_handlers TO geocoder_worker;
   GRANT USAGE ON SCHEMA places TO geocoder_worker;   -- and what it writes, as it needs it
   ```

3. Register the handler, and the pipeline that names it. A handler's `runner` is the role whose
   members may claim its work. A step comes only after steps written before it, which is what
   keeps a pipeline in order and without a cycle.

   ```sql
   INSERT INTO platform.handlers (name, runner, lease, attempts, notes)
   VALUES ('geocoder', 'platform_handlers', '5 minutes', 3,
           'Looks a place up and writes its boundary.');

   INSERT INTO platform.pipelines (name, definition) VALUES ('nightly', '{"steps": [
     {"name": "extract", "handler": "extractor"},
     {"name": "geocode", "handler": "geocoder", "after": ["extract"],
      "input": {"rows": {"step": "extract", "path": ["rows"]}}},
     {"name": "load", "handler": "loader", "after": ["geocode"]}]}'::jsonb);
   ```

4. Start a run. A run may be named, so that starting it again under that name is the same run
   and not a second one.

   ```sql
   SELECT platform.enqueue('nightly', '{"day": "2026-01-01"}'::jsonb, 'nightly-2026-01-01');
   ```

   A step is queued when every step it comes after is done, and is given what its definition
   says: the run's payload, or an object of the keys it names, taken from the results of the
   steps before it — the whole result where the value is a step's name, the part at `path`
   where it is an object. A schedule starts runs rather than doing the work itself:

   ```sql
   SELECT cron.schedule('nightly', '17 3 * * *',
     $$SELECT platform.enqueue('nightly', jsonb_build_object('day', current_date))$$);
   ```

5. Run the handler. `@platform/core/jobs` is the handler's side: it claims what is ready,
   renews the claim while a job runs, and finishes it as done or as failed.

   ```ts
   import { work } from '@platform/core/jobs'

   const ended = await work(db, {
     handler: 'geocoder',
     run: async (job) => ({ rows: await geocode(job.payload.rows) }),
   })
   ```

   A handler that has more to do calls it again, or listens on the channel `platform_jobs`,
   where the database announces a run's id as work is queued.

What bounds a job, and what it does not:

- **A claim runs out.** A claim holds for the handler's `lease` and is renewed while the job
  runs. A handler that holds a job past its lease has lost it: another may claim it, and the
  first is refused when it tries to renew or to finish. A step that may be tried twice is
  written to be done twice without harm.
- **A failure is tried again, later.** A failed job is queued again after ten seconds, doubled
  for each attempt, until the handler's `attempts` are spent; it is then `dead`, and stays so.
  Nobody but an operator may hurry a job that is waiting.
- **A job is what it was made.** Its run, step, handler and payload cannot be rewritten, and a
  job that has ended cannot be reopened. What each attempt did is kept in `platform.job_runs`.
- **The queue keeps no row history.** The queue and the attempts are written over many times a
  second; the handlers and the pipelines keep versions, as the things a person made. A job is
  pruned by the one who started its run, and by an operator.
- **The statement timeout applies** to a handler's own statements, as to any session: a step
  that reads or writes a great deal works in batches of its own.
- **Nothing calls out of the database.** The database cannot start a handler; a handler comes to
  it. Where work must reach a service, the handler does it.
- **A handler is its role.** It reads and writes with that role's grants and row policies, and
  may say what it likes of its own jobs: nothing here lets it do what its role may not.

## Run the relay

Set the required environment variables, then run `bun run relay` from the
repository root. The Bun process serves TLS itself. If a proxy is involved, configure
it to carry WebSocket traffic to the relay's TLS listener. The address limit uses
the IP the relay sees.

| Variable                                               | Purpose                                                                                                                                                                                                                                   |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PGHOST`, `PGDATABASE`                                 | Required upstream host and allowed database.                                                                                                                                                                                              |
| `PGPORT`                                               | Upstream port. Defaults to `5432`.                                                                                                                                                                                                        |
| `PGSSLROOTCERT`                                        | Optional CA file for the upstream certificate. Otherwise the runtime trust store applies.                                                                                                                                                 |
| `RELAY_UPSTREAM_AUTH`                                  | How the upstream asks a session to authenticate: `oauth` (the default) for PostgreSQL's own challenge, which the relay answers with the browser's token, or `password` for a managed server that takes the same token as a password.      |
| `RELAY_UPSTREAM_ALPN`                                  | `required` (the default) refuses an upstream that does not speak the protocol's ALPN; `off` accepts one whose gateway negotiates none. The certificate is checked either way.                                                             |
| `RELAY_ORIGINS`                                        | Required comma-separated exact HTTPS origins, with no paths or trailing slashes.                                                                                                                                                          |
| `RELAY_TLS_CERT`, `RELAY_TLS_KEY`                      | Required PEM file paths for the relay listener.                                                                                                                                                                                           |
| `RELAY_TLS`                                            | `required` (the default) serves TLS itself. `off` serves plain HTTP, for an edge in front that terminates TLS and is the only way to the listener.                                                                                        |
| `RELAY_PEER`                                           | Where the address a session is counted and rate-limited by comes from: `socket` (the default) for the peer of the connection, or `forwarded` for the rightmost `X-Forwarded-For` entry an edge writes. `forwarded` needs `RELAY_TLS=off`. |
| `RELAY_BIND`, `RELAY_PORT`                             | Listener address and port. Default to `127.0.0.1` and `8081`.                                                                                                                                                                             |
| `RELAY_MAX_SESSIONS`, `RELAY_PER_IP`, `RELAY_PER_ROLE` | Session caps. Default to `32`, `8`, and `4`.                                                                                                                                                                                              |
| `RELAY_MAX_LOGGING_IN`                                 | Sessions that may be logging in at once, before the database has accepted a token. Defaults to `8`. A session that opens and never answers the challenge holds a slot for as long as it may log in, so these have a budget of their own.  |
| `RELAY_LOGIN_SECONDS`                                  | How long a session may take to log in. Defaults to `10`. A shorter window holds a login slot for less time, which is what keeps a client that opens sessions and never signs them in from keeping everybody else out.                     |
| `RELAY_UPGRADES_PER_IP`                                | Upgrade attempts one address may make in a second. Defaults to `32`. Each address has its own.                                                                                                                                            |
| `RELAY_SESSION_SECONDS`                                | Maximum session lifetime. Defaults to `900` seconds. A valid token expiry can shorten it.                                                                                                                                                 |
| `RELAY_ALLOWED_ROLES`                                  | Optional comma-separated list of permitted login roles.                                                                                                                                                                                   |
| `RELAY_METRICS_BIND`, `RELAY_METRICS_PORT`             | Private HTTP listener. Defaults to `127.0.0.1:9091`. Set the bind to `off` to disable it.                                                                                                                                                 |
| `RELAY_LOG_LEVEL`                                      | Set `off` to suppress logs. Defaults to `info`.                                                                                                                                                                                           |

The metrics listener's `/health` reports that the process is serving requests.
Its `/metrics` endpoint is for Prometheus. Verify upstream connectivity and
authorization with a browser sign-in and a query as an ordinary account.

With `RELAY_UPSTREAM_AUTH=password` the relay carries the upstream's own exchange and
reads nothing of it, so it cannot say when the token ends: a session then lasts
`RELAY_SESSION_SECONDS`, unless the upstream asks for the password in the clear and
the token in it says otherwise.

### Run the relay behind a terminating edge

A container platform's HTTP ingress ends TLS before the container, so there the relay is run
with `RELAY_TLS=off` and the edge holds the browser's certificate. Its listener then answers
plain HTTP; its upstream is what it always is, verified TLS to PostgreSQL. With
`RELAY_PEER=forwarded` a session is counted and rate-limited by the rightmost
`X-Forwarded-For` entry the edge appended, which is the client's own address; without it
every browser is the edge's address, and a request that forwards no address is counted as
the edge.

What the deployment takes on:

- The browser's TLS ends at the edge, so the person's access token and every statement and
  result cross from the edge to the relay in the clear. The refresh token does not: it stays
  between the browser and the issuer. See [identity and transport](security.md#identity-and-transport).
- The relay's listener is reached only through the edge, over a network the deployment
  trusts. A peer that reaches it directly writes `Origin` and `X-Forwarded-For` as it likes.
- The edge's timeouts bound a session. An edge that closes a connection it has not heard on
  for a while ends a session the relay would have kept: a managed ingress that closes idle
  connections after four minutes cut a session left idle at 241 seconds, and left one with a
  query every twenty seconds alone. A relay behind such an edge sets `RELAY_SESSION_SECONDS`
  below that, so that it ends a session itself and the browser is told why.
- Scale on what the edge counts. An HTTP scale rule does not count an open WebSocket; a TCP
  rule counts the connections, one for each session.
- More than one relay holds more than one set of limits, so set the limits on the database's
  roles as well.

Health and readiness are on the relay's own listener, at `/health` and `/ready`. The metrics
stay on their own private listener, which the edge does not reach.

## Publish the site

Build the site with its issuer, relay, and database settings. Serve the generated
files and headers together at the root of its HTTPS origin. See
[static hosting](../docs/static-hosting.md) for build variables and checks. For a
hosting rollback, restore the previous matching artifact, runtime configuration,
and response headers.

## Deployment assets

### A deployment

[deploy](../deploy/README.md) is how a deployment is made: four containers — the database, the
issuer, the relay and the site — reached at `id.`, `rx.`, `ui.` and `db.` under one domain, and
configured by one file, `deploy/platform.env`. It runs on one host with Docker or Podman
([`deploy/compose/compose.deploy.yaml`](../deploy/compose/compose.deploy.yaml)) or on a
Kubernetes cluster ([`deploy/k8s`](../deploy/k8s)), with the same images, the same environment
and the same certificate paths either way.

### OpenTofu

[tofu](../tofu/README.md) holds the OpenTofu that provisions what a deployment
runs on — the host or cluster, its storage and its addresses — for whichever platform it is
made on. The platform itself is deployed to that host or cluster as
[the Compose stack](#local-compose-stack) or as Kubernetes manifests; OpenTofu makes the
ground they stand on and nothing else.

### Local Compose stack

The [Compose file](../deploy/compose/compose.yaml) runs Campaigns with PostgreSQL,
the platform's issuer, Traefik, the relay, and the built site. It binds published ports
to loopback. The sign-in pages are the site's own: Campaigns' site build writes them, in the
interface's look, and the issuer sends the browser to them: see
[the sign-in pages](../examples/campaigns/README.md#the-sign-in-pages).
Use a fresh Compose volume for initialization. The stack applies the installer and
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

Build and publish deploy/images/Dockerfile's `relay` target. Render the environment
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

The optional [DDL guard](../deploy/images/postgres/sql/guard.sql) protects row security and the
history triggers from changes by ordinary table owners. Install it as cluster
superuser after the installer. Review [catalog hardening](../deploy/images/postgres/sql/harden.sql)
separately because its shared-catalog permissions affect the cluster. The
[doctor script](../deploy/images/postgres/sql/doctor.sql) checks the deployment. The
[restore script](../deploy/images/postgres/sql/restore.sql) removes the optional guard and puts
public catalog read permissions back. The
[scheduler script](../deploy/images/postgres/sql/pg_cron.sql) is described under
[scheduled jobs](#schedule-jobs).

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
   issuer's storage is PostgreSQL, [`deploy/images/auth/manage.sql`](../deploy/images/auth/manage.sql)
   gives the members of `auth_admins` the means:

   ```sql
   SELECT identity.end_sessions('alice@example.com');
   ```

   It deletes every refresh token of that person and answers how many there were. The token a
   browser holds now is good until it expires (`AUTH_TOKEN_LIFETIME`, an hour by default), so
   do both steps: the role stops it at once, and the tokens stop it from coming back. Shorten
   `AUTH_REFRESH_LIFETIME` to bound how long an unclosed sign-in can last.

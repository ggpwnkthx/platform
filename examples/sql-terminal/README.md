# SQL terminal example

A site where a signed-in person types SQL and reads PostgreSQL's answer. It is a static
site, like every site of the platform: files, served by a file server, with the issuer and
the relay as services of their own. It shows how two packages are used, in as little code
as that takes:
[`@platform/auth`](../../packages/auth/README.md) signs the person in, and
[`@platform/relay`](../../packages/relay/README.md) carries their PostgreSQL session from
the browser. PostgreSQL checks the token itself and logs the person in as their own role.

```mermaid
flowchart LR
  browser[browser]
  auth["@platform/auth"]
  relay["@platform/relay"]
  postgres[(PostgreSQL 18)]
  browser -->|OIDC| auth
  auth -->|its signing keys| postgres
  browser -->|WSS /pg| relay
  relay -->|verified TLS| postgres
```

The site is the part in the middle: it holds no session of its own, it decides nothing, and
it is built into files that any server may serve. It is written in TypeScript and React, as
the platform's own pages are, and it holds no protocol of its own: the two packages come
with a client each, and the site uses them.

- [`@platform/auth/client`](../../packages/auth/README.md#the-client) — the client of the
  issuer: the sign-in, the code, the renewal, and the pages the issuer asks a site to draw.
- [`@platform/relay/client`](../../packages/relay/README.md#the-client) — the client of the
  relay: the driver, and one PostgreSQL session through the relay.
- [`@platform/core/config`](../../packages/core/README.md) — the deployment's answer to the
  pages: where the issuer and the relay are, and which database a session may open.

The example is in a folder and a half, and the difference is what is published:

- [`site/`](site) — the site: the two documents, their scripts, and the policy of the
  sign-in it keeps. This is what a deployment publishes, as the files `vite build` writes.
- [`run.ts`](run.ts), [`issuer.ts`](issuer.ts) and [`sql/`](sql) — what this machine
  runs beside it: the addresses and the database of the run, the issuer's configuration,
  and the one person. A deployment has all of that already.

| File                                                   | What it holds                                                            |
| ------------------------------------------------------ | ------------------------------------------------------------------------ |
| [`site/index.html`](site/index.html)                   | The document the terminal is drawn in.                                   |
| [`site/main.tsx`](site/main.tsx)                       | Mounts the terminal.                                                     |
| [`site/terminal.tsx`](site/terminal.tsx)               | The terminal: a statement, and the answer PostgreSQL gave.               |
| [`site/sign-in.ts`](site/sign-in.ts)                   | The site's own sign-in: the code, the sign-in it keeps, and the renewal. |
| [`site/style.css`](site/style.css)                     | The site's own look: a file, as the site's policy asks.                  |
| [`site/sign-in/index.html`](site/sign-in/index.html)   | The document the issuer's page is drawn in.                              |
| [`site/sign-in/main.tsx`](site/sign-in/main.tsx)       | Mounts the issuer's page.                                                |
| [`site/sign-in/sign-in.tsx`](site/sign-in/sign-in.tsx) | What the issuer says is on its page, and the answer sent back.           |
| [`vite.config.ts`](vite.config.ts)                     | The build: two documents, and the deployment's answer beside them.       |
| [`run.ts`](run.ts)                                     | The run: the addresses, the database, and the services it is run with.   |
| [`issuer.ts`](issuer.ts)                               | The issuer's configuration: it is a service of its own.                  |
| [`sql/role.sql`](sql/role.sql)                         | The one person, and the PostgreSQL role of their name.                   |

The run is read by [`scripts/dev.ts`](../../scripts/dev.ts), the engine every example
shares: it names the example on the command line (`bun run dev sql-terminal`) and starts
what the example's own file says.

## Run it

On Linux, with Bun 1.4.3 or newer and Podman or Docker, from the repository root:

```bash
bun install --frozen-lockfile
bun run dev:terminal
```

The first run builds the PostgreSQL image, which takes a few minutes. It is ready when it
prints this:

```text
Open the relay first, and accept the browser's warning about the certificate at it:

  https://localhost:5444/health   the relay, which answers ok

Then the site, and accept the warning about its certificate as well:

  https://localhost:5443/         sign in as terminal@example.test, password platform

Ctrl+C stops everything and removes the database.
```

1. Open `https://localhost:5444/health` and accept the warning. The relay answers `ok`.
   Open it first: the site reaches the relay over a WebSocket, and a browser does not ask
   about a WebSocket's certificate. The connection only fails.
2. Open `https://localhost:5443/` and accept the warning there too. The site goes to the
   issuer and comes back to its own sign-in page, `https://localhost:5443/sign-in/`.
3. Enter `terminal@example.test` and `platform`, and press **Sign in**. The site comes back
   with one line of SQL, `SELECT current_user, current_database()`.
4. Press **Run**. The answer is the role PostgreSQL logged the person in as:

   ```json
   [
     {
       "current_user": "terminal@example.test",
       "current_database": "terminal"
     }
   ]
   ```

The run's output has a line for each half: the issuer logs `"msg":"signed in"`, and
the relay logs `"event":"session.closed"` when a session ends, for instance when the site
is closed. The certificate is the one the repository's dev stack makes, in `.dev/certs`.
Ctrl+C removes the container with its database.

## Follow the sign-in

`@platform/auth` is used in two places: [`issuer.ts`](issuer.ts) is its
configuration, and [`@platform/auth/client`](../../packages/auth/src/client.ts) is its
client — the site's own use of it is in [`site/sign-in.ts`](site/sign-in.ts).

1. **Run the issuer.** It is a service of its own, with its own configuration:
   `bun packages/auth/src/main.ts serve examples/sql-terminal/issuer.ts`. It listens
   on the address its configuration names, and it draws no page: it sends the browser to
   the page of the client, which here is the site's own `sign-in/index.html`.
2. **Leave for the issuer.** `signIn()` in the issuer's client reads the issuer's discovery
   document and sends the browser to its `/auth` endpoint with the client's name, the
   registered address, the scopes `openid email`, and a PKCE challenge. The verifier behind
   the challenge and the state stay in the tab's session storage, so that only the tab that
   began the sign-in may finish it.
3. **Draw the issuer's password page.** The issuer draws no page. It sends the browser to
   the page named by `frontend`, with the handle of an interaction in the fragment:
   `https://localhost:5443/sign-in/#i=…`. `page()` in the issuer's client asks the issuer
   what to draw, `GET /interaction/<handle>`, and is told in JSON: the page is `password`,
   the `action` to post to, the `username` typed before, and whether it was `invalid`. The
   form sends the two fields the issuer names, `login` and `password`, to that `action`:
   `answer()` in the same client sends them, so that a refusal may be said in the page. The
   issuer checks them and answers with the address to go on to: back to the form when they
   do not match, and on to the registered address with a code when they do,
   `https://localhost:5443/?code=…`.
   [The pages](../../packages/auth/README.md#the-pages) lists what else an issuer may ask
   a site to draw.
4. **Exchange the code.** `signedIn()` in the issuer's client gives `authorizationCodeGrant`
   the address the browser came back to and the verifier, and the issuer answers with the
   tokens. The access token carries the claim that names the role, `email`, and it is the
   login itself. What the site does with the tokens is its own business:
   [`site/sign-in.ts`](site/sign-in.ts) keeps the sign-in in the tab's session storage, so
   that loading the page again does not end it, and renews the token with the refresh token
   that came with it.

## Follow the first query

`@platform/relay` is used in two places as well: the run starts the relay in front of a
PostgreSQL that trusts the issuer, and the site's own use of it is in
[`site/terminal.tsx`](site/terminal.tsx) — through the relay's client.

1. **Tell PostgreSQL whom to trust.** The run starts the image of
   [`deploy/images/postgres`](../../deploy/images/postgres), PostgreSQL 18 with `pg_oidc_validator`.
   `PLATFORM_OIDC_ISSUER` names the one issuer whose tokens are logins, exactly as the
   tokens name it. The image's [entrypoint](../../deploy/images/postgres/entrypoint.sh) writes
   it into an `oauth` rule of `pg_hba.conf`, and has the validator match the token's
   `email` to the role. PostgreSQL fetches the issuer's keys itself, so the container
   shares the host's network to reach `localhost`. Then the person, in
   [`sql/role.sql`](sql/role.sql): `CREATE ROLE "terminal@example.test" LOGIN`. No role
   has a password.
2. **Run the relay.** It is a service of its own, with its own settings:
   `bun packages/relay/src/server.ts`, which reads them from its environment.
   `RELAY_ORIGINS` is the site's exact origin, `RELAY_TLS_CERT` and `RELAY_TLS_KEY` are
   for the relay's own listener, and the `PG` settings name the one database a session may
   open.
3. **Open a session from the site.** `open()` in the relay's client. The driver is
   [Neon's](https://github.com/neondatabase/serverless), node-postgres over a WebSocket.
   `wsProxy` points it at the relay's `/pg`, which `config.json` names.
   `withToken(Client)`, from `@platform/core/token-client`, answers PostgreSQL's OAuth
   challenge with the access token, and `pipelineConnect = false` makes the driver wait
   for that challenge. The relay checks the site's origin, reads the startup packet for
   the role and the database, and passes the challenge and the token between the site and
   PostgreSQL. PostgreSQL verifies the token against the issuer's keys and logs the
   person in as the role its `email` names. From then on the relay carries bytes.
4. **Run SQL.** Each **Run** is one `query()` on that session, so what a session holds
   stays: run `CREATE TEMP TABLE scratch AS SELECT 42 AS answer`, then
   `SELECT * FROM scratch`. What the role may do is PostgreSQL's decision. This role has
   been granted nothing, so `CREATE TABLE public.mine (n int)` is refused. The relay ends
   a session 15 minutes after it opened (`RELAY_SESSION_SECONDS`). The token lasts
   longer, 24 hours by default, so the site forgets the session and the next **Run**
   opens another with the same token.

## Publish it

The site is files, and a deployment publishes them:

```bash
PLATFORM_ISSUER=https://idp.example.com \
PLATFORM_CLIENT_ID=sql-terminal \
PLATFORM_RELAY_URL=wss://relay.example.com/pg \
PLATFORM_DATABASE_NAME=terminal \
bun run build:terminal
```

The output is in `examples/sql-terminal/.dist`: the two documents, the bundle, the
deployment's answer (`config.json`), and the headers a CDN is to serve them with
(`_headers`). The site's origin must be in the relay's `RELAY_ORIGINS`, and the issuer's
`web.allowedOrigins` must name it too, so that the site may ask for the discovery
document, for a token, and for the state of a page. The issuer's `frontend.site` is the
site's own address, and `frontend.path` is `/sign-in/`, where the sign-in page is served.
[Static hosting](../../docs/static-hosting.md) says what a CDN is to be given.

## When it does not work

- **`ERROR: All attempts to open a WebSocket to connect to the database failed.`** The
  browser has not accepted the relay's certificate, or the site's origin is not the one in
  `RELAY_ORIGINS`. The site must be opened as `localhost`, not `127.0.0.1`.
- **`ERROR: Connection terminated unexpectedly` after a Run.** The relay refused or lost
  the login. Its `session.closed` line in the run's output names the `outcome`:
  `role_refused` for a fifth session of one role (`RELAY_PER_ROLE` is 4), and
  `upstream_failure` when it could not reach PostgreSQL.
- **`PostgreSQL did not start.`** Most often another server holds port 55432. The four
  ports are in [`run.ts`](run.ts).

## Make it yours

- **Names and addresses.** The issuer's URL is one string in [`run.ts`](run.ts), and it is
  in three places: the issuer's configuration, the site's `config.json`, and PostgreSQL's
  `PLATFORM_OIDC_ISSUER`. The browser and PostgreSQL must both reach it. The site's origin
  is in `frontend.site`, in `redirectURIs`, in `RELAY_ORIGINS`, and in `web.allowedOrigins`.
- **The issuer.** By itself it runs as `bun packages/auth/src/main.ts serve <config>`,
  over plain HTTP behind your TLS. Give it `sqlite3` or `postgres` storage, so that its
  signing key outlives a restart. Accounts can be rows of its `passwords` table, or come
  from an upstream provider (`connectors`).
- **The sign-in page.** A plain form is the least a page can do: what was typed is sent to
  the issuer, and to nothing else. The platform's own page posts with `fetch` and reads
  the issuer's JSON answer, so it can say why a sign-in was refused, as after too many
  failed attempts.
- **PostgreSQL.** [Operations](../../docs/operations.md#configure-postgresql-and-the-issuer)
  says what a deployment's server needs. Make a `LOGIN` role for each person, named as
  their email, and grant it what the person may do.
- **The relay.** By itself it runs as `bun run relay`, with the same settings in its
  environment. It admits a startup packet that carries `user`, `database`,
  `application_name` and `client_encoding` alone, so set anything else, such as
  `statement_timeout`, with `SET` once the session is open.
- **The site.** The two clients are the platform's own:
  [`@platform/auth/client`](../../packages/auth/README.md#the-client) and
  [`@platform/relay/client`](../../packages/relay/README.md#the-client). What the site
  adds is its policy: which sign-in it keeps, and for how long.
  [`packages/ui/src/session`](../../packages/ui/src/session) is the interface's, which keeps
  the sign-in across a reload, renews the token with the refresh token, and pools its
  sessions.

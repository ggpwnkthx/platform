# SQL terminal example

A page where a signed-in person types SQL and reads PostgreSQL's answer. It shows how two
packages are used, in as little code as that takes:
[`@platform/auth`](../../packages/auth/README.md) signs the person in, and
[`@platform/relay`](../../packages/relay/README.md) carries their PostgreSQL session from
the browser. PostgreSQL checks the token itself and logs the person in as their own role.

```text
page ── HTTPS /oidc ──▶ @platform/auth ◀── its signing keys ──┐
page ── WSS /pg ──────▶ @platform/relay ── verified TLS ──▶ PostgreSQL 18
```

| File                         | What it holds                                                          |
| ---------------------------- | ---------------------------------------------------------------------- |
| [`server.ts`](server.ts)     | The issuer and the relay. It is what `bun run dev:terminal` runs.      |
| [`page.ts`](page.ts)         | The page's script: the sign-in, then SQL through the relay.            |
| [`index.html`](index.html)   | The issuer's password form, a line of SQL, and the answer.             |
| [`config.ts`](config.ts)     | The ports, names and addresses both sides read.                        |
| [`postgres.ts`](postgres.ts) | Scaffolding, and no part of either package: PostgreSQL in a container. |

## Run it

On Linux, with Bun 1.4.3 or newer and Podman or Docker, from the repository root:

```bash
bun install --frozen-lockfile
bun run dev:terminal
```

The first run builds the PostgreSQL image, which takes a few minutes. It is ready when it
prints this:

```text
Open both, and accept the browser's warning about the certificate at each:

  https://localhost:5444/health   the relay, which answers ok
  https://localhost:5443/         the page: sign in as terminal@example.test, password platform

Ctrl+C stops the servers and removes the database.
```

1. Open `https://localhost:5444/health` and accept the warning. The relay answers `ok`.
   Open it first: the page reaches the relay over a WebSocket, and a browser does not ask
   about a WebSocket's certificate. The connection only fails.
2. Open `https://localhost:5443/` and accept the warning there too. The page goes to the
   issuer and comes back as a password form.
3. Enter `terminal@example.test` and `platform`, and press **Sign in**. The page comes back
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

The launcher's output has a line for each half: the issuer logs `"msg":"signed in"`, and
the relay logs `"event":"session.closed"` when a session ends, for instance when the page
is closed. The certificate is signed by a CA made for this run. Ctrl+C removes it, and
the container with its database.

## Follow the sign-in

`@platform/auth` is used in two places: [`server.ts`](server.ts) runs the issuer, and
[`page.ts`](page.ts) is its client.

1. **Run the issuer.** `server.ts` gives `parseConfig` the
   [configuration](../../packages/auth/README.md#configuration), opens its storage with
   `Storage.open`, and makes the issuer with `createApp`. The issuer has no listener of
   its own: `app.fetch` answers a request. So the page's `Bun.serve` serves the page at
   `/` and hands the issuer every other request, and the issuer answers under the path of
   its URL, `/oidc`. Each key of the configuration has its reason beside it.
2. **Leave for the issuer.** `signIn()` in `page.ts`. With
   [openid-client](https://github.com/panva/openid-client), the page reads the issuer's
   discovery document and sends the browser to its `/auth` endpoint with the client's
   name, the registered address, the scopes `openid email`, and a PKCE challenge. The
   verifier behind the challenge stays in the tab's session storage.
3. **Draw the issuer's password page.** The issuer draws no page. It sends the browser to
   the page named by `frontend`, with the handle of an interaction in the fragment:
   `https://localhost:5443/#i=…`. `askPassword()` asks the issuer what to draw,
   `GET /oidc/interaction/<handle>`, and is told in JSON: the page is `password`, the
   `action` to post to, the `username` typed before, and whether it was `invalid`. The
   form in [`index.html`](index.html) posts the two fields the issuer names, `login` and
   `password`, to that `action`. The issuer checks them and answers with a redirect: back
   to the form when they do not match, and on to the registered address with a code when
   they do, `https://localhost:5443/?code=…`.
   [The pages](../../packages/auth/README.md#the-pages) lists what else an issuer may ask
   a site to draw.
4. **Exchange the code.** `signedIn()` gives `authorizationCodeGrant` the address the
   browser came back to and the verifier, and the issuer answers with the tokens. The ID
   token says who signed in: its `email` is the role to ask PostgreSQL for. The access
   token carries the same claim, and is the login itself. Both stay in memory, so loading
   the page again signs in again.

## Follow the first query

`@platform/relay` is used in two places as well: `server.ts` runs the relay in front of a
PostgreSQL that trusts the issuer, and `page.ts` connects through it.

1. **Tell PostgreSQL whom to trust.** [`postgres.ts`](postgres.ts) runs the image of
   [`deploy/postgres`](../../deploy/postgres), PostgreSQL 18 with `pg_oidc_validator`.
   `PLATFORM_OIDC_ISSUER` names the one issuer whose tokens are logins, exactly as the
   tokens name it. The image's [entrypoint](../../deploy/postgres/entrypoint.sh) writes
   it into an `oauth` rule of `pg_hba.conf`, and has the validator match the token's
   `email` to the role. PostgreSQL fetches the issuer's keys itself, so the container
   shares the host's network to reach `localhost`, and `PLATFORM_OIDC_CA` names the CA of
   the issuer's certificate. `PLATFORM_TLS_CERT` and `PLATFORM_TLS_KEY` are PostgreSQL's
   own certificate, which the relay verifies. Then the person:
   `CREATE ROLE "terminal@example.test" LOGIN`. No role has a password.
2. **Run the relay.** `startRelay(settings({ … }))` in `server.ts` takes the
   [settings](../../packages/relay/README.md#run) that `bun run relay` reads from its
   environment. `RELAY_ORIGINS` is the page's exact origin, `RELAY_TLS_CERT` and
   `RELAY_TLS_KEY` are for the relay's own listener, and the `PG` settings name the one
   database a session may open.
3. **Open a session from the page.** `connect()` in `page.ts`. The driver is
   [Neon's](https://github.com/neondatabase/serverless), node-postgres over a WebSocket.
   `wsProxy` points it at the relay's `/pg`. `withToken(Client)`, from
   `@platform/core/token-client`, answers PostgreSQL's OAuth challenge with the access
   token, and `pipelineConnect = false` makes the driver wait for that challenge. The
   relay checks the page's origin, reads the startup packet for the role and the
   database, and passes the challenge and the token between the page and PostgreSQL.
   PostgreSQL verifies the token against the issuer's keys and logs the person in as the
   role its `email` names. From then on the relay carries bytes.
4. **Run SQL.** Each **Run** is one `session.query` on that session, so what a session
   holds stays: run `CREATE TEMP TABLE scratch AS SELECT 42 AS answer`, then
   `SELECT * FROM scratch`. What the role may do is PostgreSQL's decision. This role has
   been granted nothing, so `CREATE TABLE public.mine (n int)` is refused. The relay ends
   a session 15 minutes after it opened (`RELAY_SESSION_SECONDS`). The token lasts
   longer, 24 hours by default, so the page forgets the session and the next **Run**
   opens another with the same token.

## When it does not work

- **`ERROR: no WebSocket to the relay.`** The browser has not accepted the relay's
  certificate, or the page's origin is not the one in `RELAY_ORIGINS`. The page must be
  opened as `localhost`, not `127.0.0.1`.
- **`ERROR: Connection terminated unexpectedly` after a Run.** The relay refused or lost
  the login. Its `session.closed` line in the launcher's output names the `outcome`:
  `role_refused` for a fifth session of one role (`RELAY_PER_ROLE` is 4), and
  `upstream_failure` when it could not reach PostgreSQL.
- **`PostgreSQL did not start.`** Most often another server holds port 55432. The three
  ports are in [`config.ts`](config.ts).

## Make it yours

- **Names and addresses.** The issuer's URL is one string in three places: the issuer's
  configuration, the page, and PostgreSQL's `PLATFORM_OIDC_ISSUER`. The browser and
  PostgreSQL must both reach it. The page's origin is in `frontend.site`, in
  `redirectURIs`, and in `RELAY_ORIGINS`. An issuer on another origin than the page also
  needs that origin in `web.allowedOrigins`.
- **The issuer.** By itself it runs as `bun packages/auth/src/main.ts serve <config>`,
  over plain HTTP behind your TLS. Give it `sqlite3` or `postgres` storage, so that its
  signing key outlives a restart. Accounts can be rows of its `passwords` table, or come
  from an upstream provider (`connectors`).
- **The sign-in page.** A plain form is the least a page can do, and it is only ever sent
  back to itself. The platform's own page posts with `fetch` and reads the issuer's JSON
  answer, so it can say why a sign-in was refused, as after too many failed attempts.
- **PostgreSQL.** [Operations](../../docs/operations.md#configure-postgresql-and-the-issuer)
  says what a deployment's server needs. Make a `LOGIN` role for each person, named as
  their email, and grant it what the person may do.
- **The relay.** By itself it runs as `bun run relay`, with the same settings in its
  environment. It admits a startup packet that carries `user`, `database`,
  `application_name` and `client_encoding` alone, so set anything else, such as
  `statement_timeout`, with `SET` once the session is open.
- **The page.** [`packages/ui/src/session`](../../packages/ui/src/session) is the
  platform's own client, made of the same pieces. It keeps the sign-in across a reload,
  renews the token with the refresh token, and pools its sessions.

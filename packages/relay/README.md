# @platform/relay

The WebSocket in front of PostgreSQL's port. The browser speaks PostgreSQL's wire
protocol over `wss://…/pg`. The relay checks the origin, reads the startup packet,
carries the login PostgreSQL asks for — its own OAuth challenge, answered with the
browser's token, or the password a managed server asks for and takes the same token
as — and then carries bytes in both directions. PostgreSQL validates the token and
decides the role. The relay holds no passwords of its own and makes no authorization
decisions.

## Run

```bash
bun run relay
```

The relay reads its settings from the environment (`src/settings.ts`):

| Variable                                               | Default                                                                                                |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| `RELAY_ORIGINS`                                        | Required. Comma-separated exact HTTPS origins.                                                         |
| `RELAY_TLS_CERT`, `RELAY_TLS_KEY`                      | Required. PEM files for the relay's own listener.                                                      |
| `RELAY_TLS`                                            | `required`. `off` serves plain HTTP, for an edge in front that terminates TLS.                         |
| `RELAY_PEER`                                           | `socket`. `forwarded` counts by the rightmost `X-Forwarded-For` an edge writes; needs `RELAY_TLS=off`. |
| `PGHOST`, `PGDATABASE`                                 | Required. `PGPORT` defaults to `5432`; `PGSSLROOTCERT` names a private CA.                             |
| `RELAY_UPSTREAM_AUTH`                                  | `oauth`. The upstream's own challenge; `password` carries a managed server's instead.                  |
| `RELAY_UPSTREAM_ALPN`                                  | `required`. `off` accepts an upstream whose gateway negotiates no ALPN.                                |
| `RELAY_BIND`, `RELAY_PORT`                             | `127.0.0.1`, `8081`                                                                                    |
| `RELAY_MAX_SESSIONS`, `RELAY_PER_IP`, `RELAY_PER_ROLE` | `32`, `8`, `4`                                                                                         |
| `RELAY_MAX_LOGGING_IN`                                 | `8`. Sessions that may be logging in at once, before the database has accepted a token.                |
| `RELAY_LOGIN_SECONDS`                                  | `10`. How long a session may take to log in, before it is closed as `auth_timeout`.                    |
| `RELAY_UPGRADES_PER_IP`                                | `32`. Upgrade attempts one address may make in a second.                                               |
| `RELAY_SESSION_SECONDS`                                | `900`. A token that expires sooner ends the session sooner.                                            |
| `RELAY_ALLOWED_ROLES`                                  | Empty: any role PostgreSQL authorizes.                                                                 |
| `RELAY_METRICS_BIND`, `RELAY_METRICS_PORT`             | `127.0.0.1`, `9091`. Set the bind to `off` to disable metrics.                                         |
| `RELAY_LOG_LEVEL`                                      | `info`. Set `off` to suppress logs.                                                                    |

See [operations](../../docs/operations.md#run-the-relay) for deployment.

## Behind an edge that terminates TLS

Where the relay runs on a platform whose ingress ends TLS before the container, set
`RELAY_TLS=off`: the relay serves plain HTTP on its listener and the edge holds the browser's
certificate. The upstream is what it always is — verified TLS to PostgreSQL, with the
protocol's ALPN where the upstream speaks it.

With `RELAY_PEER=forwarded` a session is counted and rate-limited by the rightmost
`X-Forwarded-For` entry, which is the one the edge appended; what a client wrote is to the
left of it. The setting needs `RELAY_TLS=off`, and it holds only while the edge is the only
way to the listener: a relay a client can reach directly would count a session by an address
the client wrote. A request that forwards no address, or one that is not an address, is
counted as the edge, so an address's limits hold for everyone together.

What such a deployment takes on, and what it gives up:

- **The edge sees the token and the SQL.** The browser's TLS ends at the edge, so the
  person's access token and every statement and result cross from the edge to the relay in
  the clear. That is the hop the relay's own TLS kept private. The refresh token does not
  cross it: it stays between the browser and the issuer.
- **Nothing else may reach the listener.** The origin check is not a network control — any
  client that is not a browser can write the header — so the relay's port is reached only
  through the edge, over a network the deployment trusts: the edge, the relay, and whatever
  runs beside them.
- **The edge's timeouts bound a session.** A platform that closes a connection it has held
  for long, or one left idle, ends a session the relay would have kept for
  `RELAY_SESSION_SECONDS`.
- **What it gains:** the certificate the browser sees is the edge's own, issued and rotated
  by the platform, and per-address limits are per client again — which they are not behind a
  load balancer that passes TLS through.

## What the limits bound, and what they do not

- **A message from the browser is at most 64 KiB.** `MAX_MESSAGE` in `src/limits.ts` is the
  WebSocket's payload limit, and it holds for the whole session: a single PostgreSQL message
  above it closes the socket. Reads are not bound this way — PostgreSQL's answers are carried
  with backpressure, up to `MAX_PENDING` — so a query may return a row larger than 64 KiB
  while an `INSERT` of one that large is refused. Load such rows with `psql`, or raise the
  limit and consider what a session may then hold.
- **The address limits are the address the relay sees.** Behind a proxy that passes TLS
  through, every browser is the proxy's address, so `RELAY_PER_IP` and `RELAY_UPGRADES_PER_IP`
  become limits for the whole relay, and one client can spend what the others might have had.
  An edge that terminates TLS and writes `X-Forwarded-For` gives the browser's own address
  back with `RELAY_PEER=forwarded`; where it writes none, the limits are the whole relay's.
  Rate-limit per client at the edge when the edge can see the client, and set the relay's own
  limits for the total.
- **The login budget is small on purpose, and anyone may spend it.** A session that opens and
  never signs in holds a login slot for `RELAY_LOGIN_SECONDS`, and `RELAY_MAX_LOGGING_IN`
  slots are all there are: with the defaults, one address making a few upgrades a second
  keeps them all, and nobody else can open a session until one is given back. Shorten the
  window, raise the budget to what sign-ins actually need, or both.
- **The limits are one relay's.** Two relays behind a load balancer each hold their own
  slots, and a cancellation is carried only for a session of the relay that receives it.
  Bound the sessions of a role on the database itself when there is more than one relay.

The [SQL terminal example](../../examples/sql-terminal/README.md#follow-the-first-query)
runs the relay as a service of its own, runs a query from a static site, and follows its
connection through the listener to PostgreSQL.

## The client

The relay has a client as well: `@platform/relay/client`, the browser's half of it, in
[`src/client.ts`](src/client.ts). It is the driver, told to speak over the relay:

| Call                    | What it does                                                                                                                                                                      |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `driverSettings(login)` | The driver's own settings for a session through the relay: the WebSocket, the role, the database, and the token.                                                                  |
| `open(login)`           | One PostgreSQL session through the relay, as the role the token names. The timeouts are said once it is open.                                                                     |
| `TokenClient`           | The driver's own client, answering PostgreSQL's OAuth challenge with the token it is given — or, where the server asks for a password, letting the driver send that token as one. |

A site opens a session with it and keeps it for as long as it has work:

```ts
const client = await open({ relay, database, role, token })
const rows = await client.query('SELECT current_user')
```

The [interface](../ui/README.md) pools these sessions, and so does the
[SQL terminal example](../../examples/sql-terminal/README.md#follow-the-first-query).

## Layout

The relay is one path, from the upgrade to the cleanup:

`src/server.ts` starts the listeners (`startRelay`) and hands each event to the session it
belongs to. `src/gate.ts` admits an upgrade: the origin, the limits, the rate.
`src/session.ts` owns one session: the login, the cancellation, the lifetime, the bytes
carried both ways with their backpressure, and what is given back when it ends.
`src/protocol.ts` is the wire itself: the startup packet, and the login the upstream asks for.
`src/channel.ts` keeps the bytes that have arrived from one end, in order.
`src/client.ts` is the other half of the relay: the browser's client of it.

`src/counters.ts` counts the slots the relay's addresses and roles hold, and `src/held.ts`
names what one relay holds while it runs: its settings, its log, its metrics, its slots and
the backend keys of its live sessions. `src/metrics.ts` keeps the eight families in
Prometheus's own registry, one registry per relay. `src/limits.ts` holds the limits,
`src/upstream.ts` the verified TLS to PostgreSQL and the protocol's ALPN, `src/outcome.ts`
the close codes, `src/log.ts` the log, and `src/settings.ts` the settings.

## Dependencies

`@prometheus-io/client` keeps the metrics: the registry, the families, and the exposition
format are its own, so the relay keeps only the eight families it names.
`@neondatabase/serverless` is the driver the browser speaks with, over the relay's
WebSocket: the integration test speaks with it too.

The relay keeps its own wire parser (`src/protocol.ts`). PostgreSQL's frames are carried
byte for byte, and the OAuth exchange is a handful of exact frames in a fixed order: a
parser that turns the stream into messages would have to be turned back into bytes to
carry them, and the bytes it made would not be the bytes PostgreSQL sent.

`pg-gateway` and Neon's `wsproxy` were left out: they carry the transport, and neither
has the relay's OAuth exchange, its session limits or its lifetime.

## Tests

```bash
bun test packages/relay
```

The local TLS tests generate one certificate with `openssl` from `PATH`, and run against a
stand-in for PostgreSQL (`test/upstream.ts`). Where `openssl` is not there, or cannot make
one, they are skipped and say so once, with what openssl said: fifteen of the twenty-nine
tests, including the OAuth exchange, the limits and the protocol faults, need it. Set
`RELAY_TESTS_REQUIRE_TLS=1` to fail instead of skip — CI does, so that a runner that cannot
make the certificate cannot pass by skipping. `test/protocol.test.ts`
needs nothing: it reads the login from bytes that are not a login, and says what the relay
makes of each. `test/live.test.ts` runs only when `TEST_RELAY_URL` names a running relay.

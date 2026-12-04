# @platform/relay

The WebSocket in front of PostgreSQL's port. The browser speaks PostgreSQL's wire
protocol over `wss://…/pg`. The relay checks the origin, reads the startup packet,
answers PostgreSQL's OAuth challenge with the browser's token, and then carries bytes
in both directions. PostgreSQL validates the token and decides the role. The relay
holds no passwords and makes no authorization decisions of its own.

## Run

```bash
bun run relay
```

The relay reads its settings from the environment (`src/settings.ts`):

| Variable                                               | Default                                                                                 |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| `RELAY_ORIGINS`                                        | Required. Comma-separated exact HTTPS origins.                                          |
| `RELAY_TLS_CERT`, `RELAY_TLS_KEY`                      | Required. PEM files for the relay's own listener.                                       |
| `PGHOST`, `PGDATABASE`                                 | Required. `PGPORT` defaults to `5432`; `PGSSLROOTCERT` names a private CA.              |
| `RELAY_BIND`, `RELAY_PORT`                             | `127.0.0.1`, `8081`                                                                     |
| `RELAY_MAX_SESSIONS`, `RELAY_PER_IP`, `RELAY_PER_ROLE` | `32`, `8`, `4`                                                                          |
| `RELAY_MAX_LOGGING_IN`                                 | `8`. Sessions that may be logging in at once, before the database has accepted a token. |
| `RELAY_UPGRADES_PER_IP`                                | `32`. Upgrade attempts one address may make in a second.                                |
| `RELAY_SESSION_SECONDS`                                | `900`. A token that expires sooner ends the session sooner.                             |
| `RELAY_ALLOWED_ROLES`                                  | Empty: any role PostgreSQL authorizes.                                                  |
| `RELAY_METRICS_BIND`, `RELAY_METRICS_PORT`             | `127.0.0.1`, `9091`. Set the bind to `off` to disable metrics.                          |
| `RELAY_LOG_LEVEL`                                      | `info`. Set `off` to suppress logs.                                                     |

See [operations](../../docs/operations.md#run-the-relay) for deployment.

The [SQL terminal example](../../examples/sql-terminal/README.md#follow-the-first-query)
runs the relay as a service of its own, runs a query from a static site, and follows its
connection through the listener to PostgreSQL.

## The client

The relay has a client as well: `@platform/relay/client`, the browser's half of it, in
[`src/client.ts`](src/client.ts). It is the driver, told to speak over the relay:

| Call              | What it does                                                                                                     |
| ----------------- | ---------------------------------------------------------------------------------------------------------------- |
| `settings(login)` | The driver's own settings for a session through the relay: the WebSocket, the role, the database, and the token. |
| `open(login)`     | One PostgreSQL session through the relay, as the role the token names. The timeouts are said once it is open.    |
| `TokenClient`     | The driver's own client, answering PostgreSQL's OAuth challenge with the token it is given.                      |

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
`src/protocol.ts` is the wire itself: the startup packet and the OAuth exchange.
`src/channel.ts` keeps the bytes that have arrived from one end, in order.
`src/client.ts` is the other half of the relay: the browser's client of it.

`src/counters.ts` counts the slots the relay's addresses and roles hold, and names what one
relay holds. `src/metrics.ts` keeps the eight families in Prometheus's own registry, one
registry per relay. `src/limits.ts` holds the limits, `src/upstream.ts` the verified TLS to
PostgreSQL and the protocol's ALPN, `src/outcome.ts` the close codes, `src/log.ts` the log,
and `src/settings.ts` the settings.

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
stand-in for PostgreSQL (`test/upstream.ts`). `test/live.test.ts` runs only when
`TEST_RELAY_URL` names a running relay.

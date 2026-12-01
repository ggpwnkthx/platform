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

| Variable | Default |
| --- | --- |
| `RELAY_ORIGINS` | Required. Comma-separated exact HTTPS origins. |
| `RELAY_TLS_CERT`, `RELAY_TLS_KEY` | Required. PEM files for the relay's own listener. |
| `PGHOST`, `PGDATABASE` | Required. `PGPORT` defaults to `5432`; `PGSSLROOTCERT` names a private CA. |
| `RELAY_BIND`, `RELAY_PORT` | `127.0.0.1`, `8081` |
| `RELAY_MAX_SESSIONS`, `RELAY_PER_IP`, `RELAY_PER_ROLE` | `32`, `8`, `4` |
| `RELAY_SESSION_SECONDS` | `900`. A token that expires sooner ends the session sooner. |
| `RELAY_ALLOWED_ROLES` | Empty: any role PostgreSQL authorizes. |
| `RELAY_METRICS_BIND`, `RELAY_METRICS_PORT` | `127.0.0.1`, `9091`. Set the bind to `off` to disable metrics. |
| `RELAY_LOG_LEVEL` | `info`. Set `off` to suppress logs. |

See [operations](../../docs/operations.md#run-the-relay) for deployment.

## Layout

`src/server.ts` starts the listener (`startRelay`). `gate.ts` admits a session by
origin and limits; `protocol.ts` and `login.ts` handle startup and the OAuth exchange;
`pump.ts` carries the session; `counters.ts` and `metrics.ts` serve the counts.

## Tests

```bash
bun test packages/relay
```

The local TLS tests generate certificates with `openssl` from `PATH`. `test/live.test.ts`
runs only when `TEST_RELAY_URL` names a running relay.

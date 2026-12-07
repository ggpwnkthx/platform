# Static hosting

Build a site from its own directory with the shared Vite plugin. The output contains
`index.html`, built assets, `config.json`, and `_headers`. Hash routes let every page use
the same HTML document. Serve the files at the root of an HTTPS origin, where the
browser can request `/config.json`.

## Build the Campaigns site

From the repository root, install the locked dependencies with Bun 1.4.3 or newer.
The example below uses placeholder hostnames. Substitute the issuer and relay for
your deployment before building.

```bash
bun install --frozen-lockfile
PLATFORM_ISSUER=https://idp.example.com \
PLATFORM_RELAY_URL=wss://relay.example.com/pg \
PLATFORM_DATABASE_NAME=platform \
bun run build
```

The output directory is `examples/campaigns/.dist`. The production build excludes
the in-browser database and demo data.

| Build variable                  | Runtime setting                                                                   |
| ------------------------------- | --------------------------------------------------------------------------------- |
| `PLATFORM_ISSUER`               | OAuth issuer URL.                                                                 |
| `PLATFORM_CLIENT_ID`            | Public client ID. Defaults to `platform-console`.                                 |
| `PLATFORM_CLAIM`                | Claim containing the database role name. Defaults to `email`.                     |
| `PLATFORM_SCOPE`                | Scopes the sign-in asks for. Defaults to `openid email`.                          |
| `PLATFORM_RELAY_URL`            | WebSocket URL for the relay's `/pg` endpoint.                                     |
| `PLATFORM_DATABASE_NAME`        | Database name. Defaults to `platform`.                                            |
| `PLATFORM_STATEMENT_TIMEOUT_MS` | Statement and idle-in-transaction timeouts, in milliseconds. Defaults to `15000`. |

A site of its own may publish the same way: the
[SQL terminal example](../../examples/sql-terminal) is built by its own Vite configuration
(`bun run build:terminal`) and writes the same `config.json` and `_headers` into its own
`.dist`, from the same environment variables.

## Upload and verify

1. Publish the directory to the static host.
2. Apply the response headers in `_headers` using the host's header configuration.
   Keep `config.json` and the HTML revalidatable. Hashed assets can be cached longer.
   If the issuer or relay changes, update the runtime configuration and its matching
   Content Security Policy together.
3. Check the public response and configuration. Replace the example hostname.

   ```bash
   curl -fsSI https://site.example.com/
   curl -fsS https://site.example.com/config.json
   ```

4. Include the site's exact HTTPS origin in `RELAY_ORIGINS`. Sign in as an ordinary
   database user and open a table the role can read.

The [operations guide](../../docs/operations.md) describes the issuer, PostgreSQL,
relay, and rollback.

# Platform

Platform is a PostgreSQL workbench: a static browser interface for browsing and editing
data, managing schemas and permissions, and running SQL. Each person signs in as their own
PostgreSQL role, and PostgreSQL enforces the grants, row policies, and constraints behind
every operation. The rules live in the database, so they apply in the browser, in `psql`,
and in any other client.

The interface reads PostgreSQL's catalogs to decide what to show, and shows the SQL for a
structured change before it runs. Platform-managed tables keep row history, which readers
see according to their current access.

## Try the example

From the repository root, with Bun 1.4.3 or newer:

```bash
bun install --frozen-lockfile
bun run dev      # a real stack: PostgreSQL, the issuer and the relay
bun run dev:ui   # the interface alone, with PostgreSQL in the browser
```

`bun run dev` runs the campaigns example at `https://app.localhost:5173/`, with PostgreSQL
and the platform's OpenID Connect issuer ([`packages/auth`](packages/auth/README.md)) in
containers: Podman, or Docker with `PLATFORM_CONTAINER=docker`. Its certificates are made
once in `.dev/certs`, so trust `ca.crt` or accept the warning. Sign in as the administrator
— `PLATFORM_ADMIN`, or else your `git config user.email` — with the development password
`platform` (`PLATFORM_DEV_PASSWORD`), then make everyone else on the Roles page. Stopping
the run removes the containers and their data.

`bun run dev <example>` runs another example the same way. `bun run build:pages` writes the
examples that need no server, with PostgreSQL in the page, to `.pages`; the `Pages` workflow
publishes them to <https://ggpwnkthx.github.io/platform/>, which is the quickest way to see
the interface: nothing to install, and nothing sent anywhere.

## Examples

- [Campaigns](examples/campaigns/README.md): the platform's own site, an advertising
  operation in four schemas, with demo roles. Published at
  <https://ggpwnkthx.github.io/platform/campaigns/>.
- [Tutorial](examples/tutorial/README.md): a small library in PostgreSQL and a six-chapter
  guided tour of the interface. Published at
  <https://ggpwnkthx.github.io/platform/tutorial/>.
- [SQL terminal](examples/sql-terminal/README.md): a static site that runs SQL through
  [`@platform/auth`](packages/auth/README.md) and [`@platform/relay`](packages/relay/README.md).
  It speaks to an issuer and a relay, so it needs a server and is not published.

## Documentation

- [User manual](docs/manual/README.md) for the interface as its readers use it.
- [Interface](docs/interface.md) and [architecture](docs/architecture.md) for the pages, the
  request path, and the code layout.
- [Privileges](docs/access.md) and [security](docs/security.md) for the access model.
- [Applying SQL](docs/sql.md), [operations](docs/operations.md),
  [deploying](deploy/README.md), [static hosting](docs/static-hosting.md), and
  [OpenTofu](tofu/README.md) for deployment.
- [Validation](docs/validation.md) for the local checks, `bun run check`, and what the
  integration tests cover.
- Packages: [core](packages/core/README.md), [ui](packages/ui/README.md),
  [relay](packages/relay/README.md), [auth](packages/auth/README.md).
- [Security policy](SECURITY.md) for what counts as a vulnerability and how to report one.

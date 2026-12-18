# Platform

Platform is a PostgreSQL workbench for browsing and editing data, managing schemas and
permissions, and running SQL. It serves a static browser interface. Each person connects
as their own PostgreSQL role, and PostgreSQL enforces the grants, row policies, and
constraints for every operation.

The project keeps business rules in the database so they apply in the browser, in
`psql`, and in other clients. The interface uses a shared component library and shows
the SQL for structured changes before running it. Platform-managed tables retain row
history that readers can see according to their current access.

## Try the example

From the repository root, with Bun 1.4.3 or newer:

```bash
bun --version
bun install --frozen-lockfile
bun run dev
```

`bun run dev` runs the site against a real stack, with Podman (or Docker, with
`PLATFORM_CONTAINER=docker`): PostgreSQL from `deploy/images/postgres` on `127.0.0.1:5432`, the
platform's OpenID Connect issuer ([`packages/auth`](packages/auth)) on
`http://localhost:5556`, the relay, and the interface at
`https://app.localhost:5173/`. Its certificates are made once in `.dev/certs`; trust
`ca.crt` in your browser or accept the warning. The server gets the Campaigns data but
none of the example people: its one person is the administrator, `PLATFORM_ADMIN` or
else your `git config user.email`, who makes everyone else on the Roles page. The issuer
keeps its storage in an `auth` schema on the same server, and while `bun run dev` runs,
every login role is an account with the development password `platform`
(`PLATFORM_DEV_PASSWORD`): a person made on the Roles page can sign in seconds later.
The administrator also manages the issuer itself under Tables → Sign-in: its identity
providers, its applications, and its accounts and their passwords
([`deploy/images/auth/manage.sql`](deploy/images/auth/manage.sql)).
PostgreSQL itself has no passwords: it accepts the issuer's tokens, and
the container's socket is the operator's way in,
`podman exec -it platform-dev-campaigns-postgres psql -U postgres platform`. Ctrl+C or SIGTERM
stops everything; the containers are removed with their data, and the next start installs
afresh.

`bun run dev` runs the campaigns example; `bun run dev <example>` runs any other one, and
`bun run dev sql-terminal` is the SQL terminal's. What a run is — the addresses, the
database, the services — is in the example's own file, `examples/<name>/run.ts`, and
`scripts/dev.ts` is the engine they share.

`bun run dev:ui` serves the interface alone, with no containers: PostgreSQL runs in the
browser using PGlite. Open the URL printed by Vite and choose one of the Campaigns demo
roles. It stores data in IndexedDB when available and initializes a fresh local database
when the installation SQL changes.

`bun run build:pages` writes that same site as files, for GitHub Pages: each example
under a path of its own, with PostgreSQL inside the page and no server at all. The
`Pages` workflow publishes `.pages` on every push to `main`, at
`https://<owner>.github.io/<repository>/`. GitHub Pages serves no response headers, so
the published examples run without the Content Security Policy a deployment has.

`bun --bun run --cwd examples/tutorial vite` serves the
[tutorial example](examples/tutorial/README.md) alone, the same way: a small library in
PostgreSQL, and a guided tour over the interface that teaches it in six chapters. It is
published to Pages beside the others, at `…/tutorial/`, and `bun run dev tutorial` runs it
against a real stack on ports of its own.

`bun run build` writes the publishable site to `examples/campaigns/.dist`. A published
site needs a PostgreSQL database, an OAuth issuer, and the TLS relay.

`bun run dev:terminal` starts the [SQL terminal example](examples/sql-terminal/README.md):
a static site that signs in with an issuer of its own and runs SQL in a PostgreSQL
session through the relay, on a disposable PostgreSQL container. Its README walks through
using `@platform/auth` and `@platform/relay`.

## Documentation

- [Campaigns example](examples/campaigns/README.md) for demo roles and database rules.
- [Tutorial example](examples/tutorial/README.md) for a guided tour of the interface.
- [Interface](docs/interface.md) for data, modeling, permissions, and SQL workflows.
- [Architecture](docs/architecture.md) for the browser, relay, database, and code layout.
- [Privileges](docs/access.md) and [security](docs/security.md) for the access model.
- [Applying SQL](docs/sql.md), [operations](docs/operations.md),
  [deploying](deploy/README.md), [static hosting](docs/static-hosting.md), and
  [OpenTofu](tofu/README.md) for deployment.
- [Validation](docs/validation.md) for local checks and integration-test scope.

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

Open the URL printed by Vite and choose one of the Campaigns demo roles. The example
runs PostgreSQL in the browser using PGlite and loads its schema and sample data on
first use. It stores data in IndexedDB when available and initializes a fresh local
database when the installation SQL changes. Stop the server with Ctrl+C.

`bun run build` writes the publishable site to `examples/campaigns/.dist`. A published
site needs a PostgreSQL database, an OAuth issuer, and the TLS relay.

## Documentation

- [Campaigns example](examples/campaigns/README.md) for demo roles and database rules.
- [Interface](docs/interface.md) for data, modeling, permissions, and SQL workflows.
- [Architecture](docs/architecture.md) for the browser, relay, database, and code layout.
- [Privileges](docs/access.md) and [security](docs/security.md) for the access model.
- [Applying SQL](docs/apply.md), [operations](docs/operations.md), and
  [static hosting](deploy/cdn/README.md) for deployment.
- [Validation](docs/validation.md) for local checks and integration-test scope.

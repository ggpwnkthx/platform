# @platform/ui

The interface: a static site whose pages speak PostgreSQL's protocol themselves, as
the person signed in. It is built on Mantine, TanStack Router and Query, and React
JSON Schema Form, with SQL queries and statements from [`@platform/core`](../core).

## Build a site

A site is a folder with a `platform.json` and a two-line `vite.config.ts`:

```ts
import { site } from '@platform/ui/vite'
export default site(import.meta.dirname)
```

`platform.json` lists the SQL files the development site applies after the platform
migration (`apply`) and, optionally, a module of site extensions (`extensions`). See
[the Campaigns example](../../examples/campaigns).

| Command, in the site's folder | Result |
| --- | --- |
| `vite` | Development site: PostgreSQL runs in the page (PGlite) with demo identities. |
| `vite build` | Published site in `.dist`, with `config.json` and a `_headers` file for the CDN. |
| `vite build --mode development` | The development site as static files. |

The published build reads `PLATFORM_ISSUER`, `PLATFORM_CLIENT_ID`, `PLATFORM_CLAIM`,
`PLATFORM_RELAY_URL`, `PLATFORM_DATABASE_NAME` and `PLATFORM_STATEMENT_TIMEOUT_MS`
into `config.json` (`src/config.ts`).

## Layout

| Path | Responsibility |
| --- | --- |
| `src/app/` | Shell, sign-in screen, and routes. |
| `src/session/` | OAuth sign-in, the relay connection, and the `InPage` contract the dev mode fills. |
| `src/pages/` | Database, schema, table, roles, versions, diagram, and SQL pages. |
| `src/data/` | Row grid, cards, row forms, staged edits, and CSV import. |
| `src/kinds/` | Columns, policies, grants, roles and other objects described as data. |
| `src/change/` | The dialog that shows a change's SQL and values, and runs it. |
| `src/form/` | Schema-driven forms. Validation is left to PostgreSQL. |
| `src/ui/` | The few components drawn by hand; `theme.ts` and `theme.css` hold the look. |
| `dev/` | The development site's in-page PostgreSQL and its choice of people. `vite.ts` brings it in for `--mode development` alone, and nothing in `src/` may import it (`biome.json`), so a published build never carries it. |

Two lint rules in `rules/` keep pages consistent: outside `src/ui`, no intrinsic
elements and no `className`, `style` or similar props.

## Tests

```bash
bun test packages/ui
```

The tests that read the Campaigns data live with the example, in
`examples/campaigns/test`, and reach into this package through `@platform/ui/testing`:
the forms it draws from a table's columns, and the statements it writes.

Browser workflows are in the repository's `e2e/` suite (`bun run test:e2e`).

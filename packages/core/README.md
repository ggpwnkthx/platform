# @platform/core

What Platform says to PostgreSQL and reads back, and what it tells a site's pages about
the deployment. The package has no interface code: it builds SQL statements, reads the
catalog, and pages rows, and it holds the vocabulary a browser and a server share. The
interface and the relay both use it. Its installer makes the platform's side of the
database: the reserved roles, `platform` schema, the tenants a deployment's rows are held
apart in, and catalog views its queries read.

## Entry points

| Import                        | Contents                                                                                                   |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `@platform/core`              | Catalog and privilege reads, row queries and filters, metadata, and the SQL builders.                      |
| `@platform/core/config`       | The deployment's answer to a site's pages: `config.json`, and the headers a CDN serves the site with.      |
| `@platform/core/db`           | The `Db` interface every driver is adapted to, and `VERSION`.                                              |
| `@platform/core/jobs`         | A handler's side of the queue: `enqueue`, `claimJobs`, `heartbeatJob`, `finishJob` and one pass of `work`. |
| `@platform/core/pglite`       | `fromPglite`: PGlite as a `Db`, for the development site and tests (`dev/pglite.ts`).                      |
| `@platform/core/token-client` | `withToken`: a node-postgres client that logs in with an OAuth token (OAUTHBEARER).                        |

## Layout

| Path              | Responsibility                                                                                                                                                      |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `install/`        | The SQL a database is installed with, run once by the cluster administrator ([operations](../../docs/operations.md)). It and the queries in `src/` change together. |
| `src/sql/`        | Statement builders for each kind of object: roles, grants, policies, columns, constraints, and the rest. `kit.ts` quotes identifiers and literals.                  |
| `src/catalog/`    | Queries over PostgreSQL's catalogs and the `platform.catalog_*` views, and the reads of the job tables.                                                             |
| `src/rows/`       | Row pages, filters, inserts, relations between rows, and the statements that link them.                                                                             |
| `src/access.ts`   | Roles, memberships, and policies as the caller can see them.                                                                                                        |
| `src/metadata.ts` | Presentation metadata from `platform.item_metadata`.                                                                                                                |
| `src/config.ts`   | The deployment's answer to a site's pages: the issuer, the relay, the database, and the claim that names the role.                                                  |
| `src/parsers.ts`  | Value parsers shared by both drivers.                                                                                                                               |
| `dev/`            | Code for the development site and tests only: the PGlite driver. Nothing in `src/` may import it (`biome.json`).                                                    |

Statements are built as text with bound values, so the interface can show the SQL
it is about to run. PostgreSQL decides whether the caller may run it.

## Tests

```bash
bun test packages/core
```

The tests that read the Campaigns data live with the example, in
`examples/campaigns/test`, and act as the example's roles. What is left here
builds statements and reads the catalog, without the example's rows.

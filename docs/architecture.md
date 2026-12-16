# Architecture

Platform puts identity, authorization, and data integrity in PostgreSQL. Schemas,
constraints, grants, and row policies apply to every client. The static interface
discovers what it can present from PostgreSQL's catalogs and sends SQL as the person
using it.

## Request path

```mermaid
flowchart LR
  Browser[Browser]
  psql[psql]
  Issuer["OAuth issuer<br/>(packages/auth)"]
  Relay["Bun relay"]
  PostgreSQL[(PostgreSQL)]
  Browser -->|authorization code with PKCE| Issuer
  Browser -->|PostgreSQL over WSS /pg| Relay
  Relay -->|PostgreSQL over TLS| PostgreSQL
  psql -->|native PostgreSQL connection| PostgreSQL
```

The browser obtains a token from the configured issuer and derives the login role from
the configured claim, normally `email`. The relay checks the browser's origin, handles
the PostgreSQL startup and OAuth exchange, and forwards the established session.
PostgreSQL's validator decides whether the token authorizes the requested role. The
application uses that role for reads and writes.

The published browser client uses Neon's node-postgres build over WebSockets. The
development client runs PGlite in the browser, applies the same migration and site SQL,
and lets the reader select a demo identity. Browser development data is subject to the
[development trust boundary](security.md#browser-development-mode).

## Interface design

Mantine supplies shared controls and theming. React JSON Schema Form renders row
and model forms from schema data. Application code focuses on PostgreSQL's catalog,
queries, and change statements. The structured change dialog shows the same SQL
and bound values that it executes under the caller's role.

## What Platform stores

| Object                                                              | Purpose                                                                          |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `platform.installation`                                             | The database version checked during interface sign-in.                           |
| `platform.catalog_*`, `platform.access_*`, and `platform.session`   | Catalog and privilege information used by the interface and available from SQL.  |
| `platform.item_metadata`                                            | Presentation metadata for schemas, tables, and columns.                          |
| `platform.layouts`                                                  | Table layouts owned by their authors and shared subject to PostgreSQL policies.  |
| `platform.settings`                                                 | What each person chose for themself: read and written by that login alone.       |
| `platform.dashboards`                                               | The pages a person builds out of the tables they may read, and shares by policy. |
| `platform.handlers` and `platform.pipelines`                        | The processes outside PostgreSQL that claim work, and the steps that order it.   |
| `platform.pipeline_runs`, `platform.job_queue`, `platform.job_runs` | The runs started, the steps waiting or done, and what each attempt did.          |
| `platform.versions` and `platform.row_versions`                     | Stored row history and the reader-facing view that applies current access.       |

`platform.create_table` creates a UUID key, actor and timestamp fields, a version
counter, and row security. An owner can attach versioning to a compatible table with a
unique UUID `id` using `platform.keep_versions`. The current row lives in its own
table. Updates and deletes record the prior row in the same transaction, with a period
protected by a PostgreSQL `WITHOUT OVERLAPS` key. See [row history](security.md#row-history)
for visibility rules.

## The workflow

The Workflow page reads what runs and what it touches from what PostgreSQL already holds:
relations, routines, triggers, publications and the scheduler's jobs are the nodes, and the
edges say how each is known — recorded by PostgreSQL, added by hand in
`platform.workflow_edges`, or read from a body (a parser fetched on demand, whose findings
are drawn as readings and never as facts). One model (`workflow/model.ts`) is read once
(`workflow/read.ts`) and drawn as flows (`workflow/Flows.tsx`, `workflow/Graph.tsx`): a flow
is a reading of that model — a node that starts, and every node that follows it (`flowsOf`)
— so nothing about a flow is kept, and one node may be in many flows. What may be done to a
node is in its details beside the steps (`workflow/Panel.tsx`, docked by
`ui/workflow/board.tsx`), what may be made from a step is behind the button under its card:
`workflow/build.ts` holds each thing a workflow is made of as a form and the statements it
comes to, and each says what it would be made from a given step (`after`); `workflow/gaps.ts`
says what a step is short of, which its details offer and **Admin** > **Workflow** lists.
Whoever may neither create in a schema nor alter a table reads the same board and is offered
nothing to do. All of it is a statement shown before it runs. See
[interface](interface.md#the-workflow).

## Scheduled work

PostgreSQL runs SQL on a schedule of its own, with pg_cron: a job is kept in the database and run
by the server as the role that scheduled it, so the same grants, row policies and history apply to
it as to a session. It is outside the migration: the server preloads the library, and
`deploy/sql/pg_cron.sql` creates the extension and says who may schedule. The development build,
which runs PostgreSQL in the page, schedules nothing. See
[operations](operations.md#schedule-jobs).

## Handed-out work

PostgreSQL also keeps work for processes outside it. A handler is such a process, registered by
name; a pipeline is steps in an order, each naming the handler that does it; a run is one start
of a pipeline; and a job is one step of a run, kept in `platform.job_queue` until a handler
claims it. The database holds the queue, the claims and what each attempt did; the handler does
the work as a role of its own, so that role's grants, row policies and row history apply to what
it writes as they do to a session's. A step is queued when every step before it is done, and is
given what its definition says it is given — the run's payload, or parts of the results of the
steps before it — so a pipeline passes data from step to step while PostgreSQL runs none of it.
A claim runs out unless it is renewed, a failure is tried again later until the handler's
attempts are spent, and a job that has ended is ended. Nothing calls out of the database: a
handler claims what is ready with `platform.claim_jobs`, and may listen on the channel
`platform_jobs` to be woken. `@platform/core/jobs` is the handler's side of it — start a run,
claim, renew, finish, and one pass of a worker loop. See
[operations](operations.md#hand-work-to-external-handlers).

## Repository layout

| Path                                      | Responsibility                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [Migrations](../packages/core/migrations) | `0001_platform.sql` installs: reserved roles, versioning, metadata, layouts, and catalog views. `0002_workflow.sql` upgrades to 0.6.0: what a workflow is made of, what a person declares, and its layouts. `0003_settings.sql` upgrades to 0.7.0: each person's own settings. `0004_dashboards.sql` upgrades to 0.8.0: the dashboards a person builds and shares. `0005_dashboard_widgets.sql` upgrades to 0.9.0: a card of words, which is drawn from no relation. `0006_jobs.sql` upgrades to 0.10.0: the handlers that claim work outside PostgreSQL, the pipelines that order it, and the runs, queue and attempts of it. |
| [Core](../packages/core)                  | SQL generation, catalog queries, row operations, and database adapters.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| [UI](../packages/ui)                      | Mantine theme and components, schema-driven forms, hash routes, and SQL review.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| [Relay](../packages/relay)                | TLS WebSocket listener, PostgreSQL login, session limits, and metrics.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| [Auth](../packages/auth)                  | The OpenID Connect issuer PostgreSQL trusts: password accounts, upstream OIDC providers, the browser and device flows, and the state of the sign-in pages, which the interface draws.                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| [Campaigns](../examples/campaigns)        | A site configuration, application schema, and sample data.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| [Tutorial](../examples/tutorial)          | A site that teaches the interface: a small application schema, and a guided tour drawn over the interface's pages.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| [Deployment assets](../deploy)            | Infrastructure and SQL references with the compatibility limits described in [operations](operations.md#deployment-assets).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

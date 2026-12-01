# Campaigns example

Campaigns models an advertising operation in PostgreSQL. It includes tenants,
advertisers, contracts, objectives, audiences, geoframes, markets, and matchbacks.
The database holds the site's access rules and constraints, so they apply to all
clients.

## Run the example

Follow the [repository quick start](../../README.md#try-the-example). The browser
loads `apply/schema.sql` and `apply/demo.sql` in the order listed in
[`platform.json`](platform.json). Vite prints the URL. Choose a demo identity after
opening it.

| Role | Demonstrates |
| --- | --- |
| `admin@example.com` | Administrative membership and model ownership through `campaigns_admins`. |
| `alice@example.com` | Planner access for Northwind and its child tenant, Northwind West. |
| `bob@example.com` | Planner access for Contoso, separate from Northwind. |
| `carol@example.com` | Viewer access for Northwind West, with commercial terms omitted by column privileges. |

## Rules in the database

- A NOLOGIN group represents each tenant. Row policies use its membership, and
  related rows can inherit visibility through their foreign keys.
- A deferred constraint trigger requires every contract to have at least one tenant
  at commit.
- An objective's pricing trigger derives budget or impressions from its commercial
  terms. Updates retain the prior terms in row history, subject to current access.
- Audience tags use an ordered join table. Market titles are unique per advertiser.
  Other rules use checks, generated columns, and triggers.

The SQL is in [the schema](apply/schema.sql). See [applying SQL](../../docs/apply.md)
for a server install and [static hosting](../../deploy/cdn/README.md) for building
the browser site.

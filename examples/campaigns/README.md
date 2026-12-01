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

## The demonstration rows

The rows are the real ones. The advertisers, their markets, the places those
markets hold and the competitors they watch beside them, and the shapes of those
places are taken from the Keystone project this example is modelled on — the
advertisers with the accounts they are bought on, the places with their addresses
and their polygons, and the two places a data provider has an issue with. The
contracts, the objectives and their terms, the audiences and the matchbacks are
written for the demo, but they hang on those rows: every objective belongs to an
advertiser that really runs the places its audiences are built from.

So the demo shows what the rules do on rows that look like the ones an agency
would have: eight advertisers across three tenants, ten markets, sixty-six places,
nine objectives with two of them still waiting for a CPM, and four of them changed
after they were made, keeping the terms they ended.

Two of the external IDs show the two forms a place can have: an ESQID
(`EF~34273`, `01~00027`) and a Placekey (`222-222@5r6-t8m-73q`).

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

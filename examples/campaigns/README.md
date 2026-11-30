# Campaigns: the example site

An advertising operation written as PostgreSQL: tenants, advertisers, contracts (insertion
orders), objectives and their terms, audiences with ordered tags, geoframes, markets and
matchbacks. It is modelled on a Keystone 6 project, but it is not a copy of it. Where Keystone
kept a rule in a hook or an access function, this site keeps it in the database, so the rule
holds for psql and for every other client as well as for the interface.

```bash
bun run dev          # PostgreSQL in the page, with these files installed; choose who to be
bun run build        # the published site, in examples/campaigns/.dist
```

`platform.json` lists the two SQL files the site applies: `apply/schema.sql` (roles, tables,
rules, rights, metadata) and `apply/demo.sql` (rows to try it with).

## The people

| Person              | Groups                       | Tenants                          | What they see                                    |
| ------------------- | ---------------------------- | -------------------------------- | ------------------------------------------------ |
| `admin@example.com` | `campaigns_admins` (owns it) | none needed: owns the tables     | everything; changes the model                    |
| `alice@example.com` | `campaigns_planners`         | Northwind, and so Northwind West | two advertisers, two contracts, three objectives |
| `bob@example.com`   | `campaigns_planners`         | Contoso                          | one advertiser, one contract, two objectives     |
| `carol@example.com` | `campaigns_viewers`          | Northwind West                   | one objective, without its CPM or budgets        |

## Keystone, and where each rule went

| In the Keystone project                                    | Here                                                                                                          |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `Tenant` list, CASL abilities (`withCASL`)                 | a NOLOGIN role per tenant; each table's row policy asks whether the reader is a member                        |
| A parent tenant sees its children's rows                   | `GRANT tenant_northwind_west TO tenant_northwind`: PostgreSQL's own role membership                           |
| `tenantFields` copying tenants down the graph              | a policy that reads the parent through its key: an objective is seen when its contract is                     |
| An objective may carry tenants of its own (`union` mode)   | `objective_tenants`, which only the administrators may write (GRANT, not code)                                |
| A contract must keep at least one tenant                   | a deferred constraint trigger, checked when the transaction commits (23514)                                   |
| `ObjectiveRevision` list: each change of terms a new row   | the objective's versions: every edit keeps the version it ends, which the platform does for every table       |
| `derive-budget.ts`: budget ⇄ impressions at the CPM        | `campaigns.price_objective()`, a BEFORE trigger; a new CPM re-prices the budget                               |
| `Market` duplicate-title hook                              | `UNIQUE (advertiser_id, title)`                                                                               |
| `currentRevision` virtual field                            | the objective itself; `objective_overview` adds the version its terms are at                                  |
| `AudienceTag` with `order`, unique pairs                   | the join table `audience_tags`, its `position` filled by a trigger; the interface shows it as a link          |
| GeoFrame `label` virtual and ESQID/Placekey regex          | a generated column and a CHECK                                                                                |
| Address normalisation in `resolveInput`                    | `campaigns.tidy_address()`, a BEFORE trigger                                                                  |
| `fieldMode: 'read'` for non-admins, `graphql.omit`         | column privileges: a planner may `UPDATE (issue_detail)` on a geoframe and nothing else                       |
| `lastDeviceCount`, `xandr`: written by a build, not people | left out of the planners' `INSERT`/`UPDATE` column grants                                                     |
| Viewers do not see commercial terms                        | `campaigns_viewers` hold `SELECT` on every column of `objectives` but `cpm` and `budget`, in its versions too |
| `User`, `Permission`, `Strategy`, `TokenGrant`             | LOGIN roles, GRANT, and the sign-in through Dex: nothing of the site's own                                    |
| `SavedQuery`                                               | the platform's saved layouts (`platform.layouts`)                                                             |
| Matchback breakdowns of up to two fields                   | a CHECK over the JSON, with a strict JSON path                                                                |

Left out on purpose: terms dated ahead and locked once in effect. Keystone's revisions were
dated rows; here a change of terms is an edit, and its history is the objective's versions,
which keep what the terms were and when, not what they will be. Also left out: the Keystone
project's calls to outside services (SafeGraph, Azure blob and table storage, FreeWheel,
address validation) and its EAV lists. They are a server's work,
and this platform has no server; a deployment that needs them runs them beside the database,
as its own role.

`packages/core/test/campaigns.test.ts` holds each person to these rules against a real
PostgreSQL (PGlite), and `e2e/dev.data.spec.ts` drives them through the interface.

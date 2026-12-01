# Platform 0.5.0 validation

0.5.0 — versions kept for every table on PostgreSQL's temporal key, the interface rebuilt on Mantine and the packages beside it, the relay kept whole, and
a new example built from a Keystone project — was checked with Bun 1.4.4, PGlite 0.6.1
(PostgreSQL compiled to WebAssembly), Playwright 1.65.1 driving Google Chrome for Testing 158,
and axe-core. No live database and no Dex were reached: the container registries were not
reachable from the machine, so neither PostgreSQL 18 with its token validator nor Dex could be
started.

| Check                                 | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `tsc --noEmit`                        | No errors, under `strict`, `noUncheckedIndexedAccess` and `noUnusedLocals`                                                                                                                                                                                                                                                                                                                                                                                                           |
| `biome lint .`, `biome format .`      | No errors, no warnings; the two consistency rules (no raw element, no styling at the point of use) in force                                                                                                                                                                                                                                                                                                                                                                          |
| `bun test`                            | 86 tests passed, 0 failed, 1 skipped (the relay's login against a live PostgreSQL 18), across 14 files                                                                                                                                                                                                                                                                                                                                                                               |
| The relay                             | Its own suite, unchanged: the origin, the first packet, the session caps, the metrics, the settings                                                                                                                                                                                                                                                                                                                                                                                  |
| The campaigns example, as each person | Tenancy through role membership, inheritance through the parent row, a viewer without the commercial terms, the budget trigger and a new CPM, a contract refused at commit without a tenant, column-level writes, a unique title per advertiser                                                                                                                                                                                                                                      |
| Versions                              | An edit keeps the version it ends; PostgreSQL's temporal key refuses an overlapping version (23P01); nobody but the trigger writes or reads `platform.versions` (42501); a viewer reads the versions of the rows they may read without the CPM or the budget, and a planner of another tenant none; a removed row's last version is its table owner's, naming who removed it; TRUNCATE refused; a table made by hand keeps versions once asked, one without a uuid id cannot (42P16) |
| The core                              | Statements through Kysely's `sql` (the 4.0 quoting tests pass on it, read through `text()`), columns and links, the search across a key, filter groups, a condition through a join table, groups counted under the reader's rights, links written in one statement, what stands on a row, the model made and renamed, a view as its reader, reach, a grant that changes nothing, a layout closed to a reader who may not read its column                                             |
| The interface's own logic             | A row's form under each person's rights, a locked link left out of the statements, only what changed written under its version, the change runner's refusals, the theme in TS and CSS agreeing, the lint rules unsilenced                                                                                                                                                                                                                                                            |
| The browser (`bun run test:e2e`)      | 17 checks passed in Chrome, each failing on any violation of the site's Content-Security-Policy and any page error                                                                                                                                                                                                                                                                                                                                                                   |
| Accessibility                         | axe on the rows, a row, a table's model, the database and schema pages: no serious or critical violation                                                                                                                                                                                                                                                                                                                                                                             |
| The published bundle                  | Served with `script-src 'self'` and `style-src 'self'` and no `unsafe` at all; no in-page PostgreSQL in it                                                                                                                                                                                                                                                                                                                                                                           |

The browser checks, in the dev mode with PostgreSQL in the page: alice sees only her tenants'
advertisers; a cell is edited, staged, shown as an UPDATE under its version and written; carol
is not shown the CPM column; a contract is made with its tenant in one statement, and one
without a tenant is refused at commit with 23514; a row shows its versions, and version 1 is
put back into the form and written as an UPDATE that makes version 4; a row opens with its form
and what stands on it, and is saved; a filter, a
search and a grouping read from the address; the gallery and the kanban; a layout saved as a
shown INSERT; a column added to a table as the owner; row security and policies; what a role
holds; the SQL page running a two-statement script and refusing carol the CPM with 42501; the
diagram of 22 tables; the command palette; the database, versions and routines pages.

Not verified here:

- **Dex, PostgreSQL 18 with pg_oidc_validator, and the relay in front of a real server.** The
  relay's own tests ran; its live test needs a PostgreSQL 18 and was skipped. The page's
  connection code is unchanged from 4.0.0.
- **Firefox.** It is not installed on this machine.
- **The deployment files** (`deploy/`): outside this rebuild.
- **The guard, `harden.sql` and `doctor.sql`**: they live in `deploy/sql`, which was not part
  of the archive, so their tests were removed with the deployment CLI.

The last full run found one fault in the dev mode, now fixed: every person's session shares
the page's one PGlite connection, and each session queued its own work. A statement still
running for the person who had just signed out finished after the next person signed in, and
put its own role back on the connection, so the next person was shown as the one before.
There is now one queue for the whole page, each turn first becomes its own person, and a
session refuses work once its person has left. The SQL check that caught it passed five runs
in a row after the fix. It never applied to a published site: there each person has their own
connection through the relay.

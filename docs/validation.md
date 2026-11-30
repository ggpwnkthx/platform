# Platform 4.0.0 validation

The fourth remake — the application layer rebuilt on its own kit, the operator's commands
moved to psql and SQL files — was verified using Bun 1.4.5, Chromium and Firefox 159,
Playwright 1.65.1 and PGlite 0.5.17 (PostgreSQL compiled to WebAssembly). No live project
database was accessed, and no container engine was running.

| Check                                        | Result                                                                                                                                                                                                                                                                                               |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bun run check`                              | Passed: the site builds, the source typechecks, lints, is formatted, and every file is within 200 lines                                                                                                                                                                                              |
| `bun test`                                   | 176 tests passed, 0 failed, 604 assertions, across 31 files, and one skipped: the token login against a real PostgreSQL 18, which the checks run, where such a server is                                                                                                                             |
| The core's own statements                    | The quoting kit, the table of kinds, the layouts, the groups of a table, the grants and their differences, the row writes and their guards, and the model of a table: its columns, its constraints, its keys, its links, its row security and its metadata                                           |
| The guard                                    | Every way round a guard that reads the statement: comments, DO blocks, renamed, disabled and replaced triggers, rules, child tables                                                                                                                                                                  |
| The page's connection and the relay          | An OAUTHBEARER login, statements both ways, one statement per query, the origin, the first packet, the session caps                                                                                                                                                                                  |
| A token login against PostgreSQL 18          | In the checks, where the server with its own token validator is started and an issuer is stood in for Dex: the token names the role and PostgreSQL logs that role in, and a token that names another role is refused (28000)                                                                         |
| The operator's SQL files                     | The migration, the example's schema and records, the CRM model, `harden`, `guard`, `restore`, `doctor`                                                                                                                                                                                               |
| The interface's own rules                    | No element drawn outside the kit, no rule silenced, no colour or size outside the tokens, nothing kept outside memory                                                                                                                                                                                |
| The interface in Chromium (`test:e2e`)       | 114 scenarios passed, under the site's own Content-Security-Policy, with no error reported by the page                                                                                                                                                                                               |
| The same in Firefox                          | 17 scenarios passed: every surface read by axe, the policy checked, and the published site signed in through the issuer                                                                                                                                                                              |
| The census, as a test                        | 47 pages read by the same script that measured 3.0.0's interface: every colour, font, background, radius and padding off a token: none; the rows of every table 40px; the fields of every form 16px apart                                                                                            |
| The accessibility of every surface           | axe over the sign-in, the rows, a row, the model of a schema and of a table, the roles, the SQL page, the activity and the database: no violation                                                                                                                                                    |
| The policy, as the headers and as the events | The published site is served with `script-src 'self'`, `style-src 'self'`, no `'unsafe-inline'`, no `'unsafe-eval'`, `object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'none'`, `form-action 'self'`; the dev mode adds only `'wasm-unsafe-eval'`; no page raised a `securitypolicyviolation` |

Seventy-eight browser scenarios ran against the dev mode, with PostgreSQL in the page: a cell
edited in the grid and the statement shown before it runs; the row written when it is run; the
gutter opening the row; the rows grouped, and a group opened that reads its own pages; a row
opened in place and the reader stepping through the page; a layout saved, shared and listed;
a link chosen and the statement shown; a relation saying the name of the row it points at,
and that row opening in a drawer; the model's columns, types, views and routines; a column made with its default and its key,
and a column keyed to another table; a table made, and renamed with what was said of it; a
constraint made; a join table made with its two keys unique together; a table's row security
forced on its owner; a privilege granted on chosen columns; a policy changed; a privilege
granted and the statement shown; the grants that are not on a table held as PostgreSQL holds
them; the rows saved as a CSV file, and rows added from one; the statement run on the SQL
page, a refusal with its SQLSTATE, and a plan; the database, its sessions, its tables by size
and its extensions; the activity; and the three people: bob writing a row and taking one
away, alice refused the row she may not write, and a row PostgreSQL refuses with its
SQLSTATE; a staged change asking before the page is left; the rows chosen in the grid and
taken away together, with their statements shown; a column filtered by, altered and dropped
from its own menu in the head of the grid; and the links of a row chosen in the grid, with
the statement that would write them. Three ran against the published site: a sign-in through an issuer and back to the
page asked for, a reload starting signed out, and the published bundle carrying no in-page
PostgreSQL.

Not verified here:

- **Dex itself.** The sign-in redirect ran against a stand-in issuer, not Dex.
- **`deploy local up` and a Kubernetes rollout.** No container engine was running here: the
  stack was not started and no manifest was rolled out. The checks build the images — the
  server, the relay and the site among them — so that a pruned workspace or a missing
  dependency is caught there; and the psql steps the stack runs beside the server were not
  run here, the same SQL files being run on PGlite. What was checked here is what can be:
  the Kubernetes manifests render and every document in them is a Kubernetes object with a
  kind and a name, and the Compose file parses and holds the stack the deployment starts.
  `deploy k8s validate` and `deploy local validate` need `kubectl` and a Compose command
  respectively, and neither was on this machine.
- **psql's own sign-in through Dex**, and every command of docs/operations.md that needs a
  PostgreSQL 18 server: they were written from PostgreSQL's documentation and the previous
  release's validated commands, not run.

## The fourth remake, continued

The round that closed the plan's open decision and built four of the features it left
unbuilt was verified with the same tools: Bun 1.4.5, Chromium and Firefox 159, Playwright
1.65.1 and PGlite 0.5.17.

| Check                            | Result                                                                                                                                                                                                                                                                  |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bun run check`                  | Passed: the site builds, the source typechecks, lints, is formatted, every file is within 200 lines, and every area holds its ceiling                                                                                                                                   |
| `bun test`                       | 183 tests passed, 0 failed, 651 assertions, across 32 files, and one skipped: the token login against a real PostgreSQL 18, which the checks run                                                                                                                        |
| The kit's own keys               | The chooser opens with the arrow keys, the walked-to choice is said with `aria-activedescendant`, and the menu walks its own items; every surface is read by axe in Chromium and in Firefox, and the policy is checked as the headers and as the events the page raises |
| The rows that point at a row     | A section says which articles are filed under it, and an article says which corrections point at it; a row that may not be read is not named, and the row that points at it opens from the aside                                                                        |
| The revisions of a row           | The row's aside says what was done to it, and for each revision the columns it changed, what they were and what they became                                                                                                                                             |
| A role's matrix of privileges    | Every table of every schema, a mark for each privilege — the whole of it, some of it, or none of it — and the row policies that bind the role; the answer is PostgreSQL's own                                                                                           |
| The chosen rows changed together | One form, one value, and every chosen row that does not hold it yet is changed: one version-guarded UPDATE for each row, shown in the bar under the grid before they run                                                                                                |
| The deployment's files           | The Kubernetes manifests render, every document in them is a Kubernetes object with a kind and a name, and the Compose file parses and holds the stack the deployment starts                                                                                            |
| The suite as a whole             | 120 scenarios passed: 97 in Chromium against the dev mode, 6 in Chromium against the published site, 11 in Firefox against the dev mode and 6 in Firefox against the published site                                                                                     |

Three defects were found by the checks while this round was made, and are fixed:

- **The chooser was not a combobox to a screen reader.** The button carried
  `role="combobox"`, which took the control's role away from `button` — the interface's own
  tests, and anything else that looks for a button, could not find it. The button is a
  button again, with `aria-haspopup` and `aria-expanded`; the field that finds is the
  combobox, and it says which choice the arrows are on.
- **The chooser's arrows only worked inside its own "Find" field.** The button opens the
  list with the arrow keys now, and the list takes the focus when it opens.
- **A row's change did not say which rows pointed at it, nor what had been done to it.**
  Both are in the row's aside now, and the aside is a file of its own, so the row's page
  stays within the two hundred lines a file may hold.
- **A row that already holds the value is not changed by the change made to the rows
  chosen together.** It holds no statement, and the reader is not asked to run one that
  would change nothing.

Two more were found by the checks that ran against the pushed tree, and are fixed:

- **A cell counted from a head that was not there.** The suite found a cell by its column's
  index, counted among the heads the grid draws — and the grid draws the heads of the
  columns it shows, and draws them again after a scroll. A column the grid did not draw
  was counted as nothing, and the last cell of the row was taken for it: the links cell of
  the grid was never opened, and a reader's hidden column was read in the wrong cell. The
  cell of a column is now found by scrolling to the column, a page at a time from the
  left, and waiting for the head of it, and a column that is not in the grid is a failure
  and not a wrong cell.
- **The reader's hidden column was read in the wrong cell, and passed for the right one.**
  The column the reader may not read is called by its own name and never by the display
  name the owner gave it, so the check looked for a name the reader is never told, found
  nothing, and read the last cell of the row — which was empty, as the hidden column is.
  The check asks for the column by its own name now, and says that the display name is
  not learned.

### The crash in Firefox, and what it was

The row of a table was read by axe in Chromium only: in Firefox, the renderer died while axe
computed the name of a button. The button was a chooser, and its name was `aria-labelledby`
over two elements, one of which was inside the button itself: a name computed from a
control's own descendant is a recursion, and Firefox 159 did not survive it. The page was not
at fault — the same page is read by axe in Chromium with no violation, and it is stable in
Firefox without axe — but a check that cannot be made in one browser is half a check.

The chooser says its name in one string now (`aria-label`, the label and the value it holds,
which is the name it had before), and the row of a table is read by axe in both browsers. The
check is no longer excluded from the Firefox projects; it is marked `@row` and it runs in
Chromium and in Firefox alike.

### The form that was not filled, and the key that did not say it signed

Two defects were found by the checks and fixed.

**A form that was not filled wrote the row as nothing.** The row's form is drawn from the
table's columns, and the row's own values arrive after it: a reader who chose something in
the window between the two had a statement built from an empty form, and it wrote every
column of the row as NULL. PostgreSQL refused it, as it should — a required column was
empty — and the reader was told that nothing changed. The statement shown was a lie about
the row. The change a form holds is built by a function of its own now, and it is not built
at all until the form holds the row: the flag that said so was declared and never read. Four
tests hold it, one of them the case that was wrong.

**A published key that did not say what it was for.** The token login against a real
PostgreSQL 18 had never run in the checks, and when it did, the server refused the token.
Its own validator reads the `use` of a published key and refuses a key without it, and the
issuer stood in for Dex published a key that did not say it signs. The key says it signs
now, and the checks print the server's log, so that a refusal by the validator is readable
where it happens.

## The round after that

The features the plan left are built, one round at a time. This round: a range of cells,
chosen with the shift key and copied as TSV and pasted as a change that is staged; a
filter's groups, where all of a group's conditions are asked or any one of them is; and a
cell's own menu. Verified with the same tools: Bun 1.4.5, Chromium and Firefox 159,
Playwright 1.65.1 and PGlite 0.5.17.

| Check                  | Result                                                                                                                                                                                                            |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bun run check`        | Passed: the site builds, the source typechecks, lints, is formatted, every file is within 200 lines, and every area holds its ceiling                                                                             |
| `bun test`             | 188 tests passed, 0 failed, 715 assertions, across 33 files, and one skipped: the token login against a real PostgreSQL 18, which the checks run                                                                  |
| The groups of a filter | A group of "all" asks every condition of it; a group of "any" asks one of them; two groups are asked together. Three tests in the core, and the browser reads the rows of each                                    |
| The range of cells     | Two cells chosen with the shift key, four with the shift key and the arrows; the range copied as TSV, one line for each row of it, and pasted into two rows as two version-guarded UPDATEs, shown before they run |
| The menu of a cell     | The value the cell holds in PostgreSQL's own words, a value set to nothing — which is not the same as an empty one — and the change forgotten. The menu opens with the context menu of the browser                |
| A new row in the grid  | The first line of the grid is where a new row is written, and what it holds is staged as an INSERT, shown with its values before it runs                                                                          |
| The rows in windows    | The first window of the rows, and another as the reader scrolls towards the end of what is read: the grid grows, and the count of the rows is said under it                                                       |
| The suite as a whole   | 124 scenarios passed: 101 in Chromium against the dev mode, 6 in Chromium against the published site, 11 in Firefox against the dev mode and 6 in Firefox against the published site                              |

The words were brought up to the code as well: `PRODUCT.md` still said that the published
site is served with `'unsafe-inline'` in its styles, and that the fourth remake was
validated in November. It is not, and the token login against a real PostgreSQL 18 is
proved by the checks. A test now reads the documents beside the source and refuses a
policy that is not the one the site is served with, or a library the interface does not
use.

## The validation of 3.0.0

The remake of 3.0.0 — the application layer rebuilt on react-admin, the operator's commands
moved to psql and SQL files — was verified on November 24, 2026 using Bun 1.4.4, Chrome,
Playwright 1.65.1 and PGlite 0.5.17 (PostgreSQL compiled to WebAssembly). No live project
database was accessed, and no container engine was running.

| Check                                | Result                                                                                                                              |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| `bun run check`                      | Passed: both site builds' source typechecks, lints, is formatted, and no file is over 200 lines                                     |
| `bun test`                           | 90 tests passed, 0 failed, 285 assertions, across 17 files                                                                          |
| Security properties, as each person  | Catalog, rows and columns, version-guarded writes, audit privacy, grants and who may grant, metadata, hidden catalogs               |
| The guard                            | Every way round a guard that reads the statement: comments, DO blocks, renamed, disabled and replaced triggers, rules, child tables |
| The SQL the platform writes          | Grants and their differences, policies, roles, fields, constraints, metadata                                                        |
| The page's connection and the relay  | An OAUTHBEARER login, statements both ways, one statement per query, the origin, the first packet, the session caps                 |
| The operator's SQL files             | The migration, the example's schema and records, the CRM model, `harden`, `guard`, `restore`, `doctor`                              |
| The interface's own rules            | No colour or size outside the theme; nothing kept outside memory; the Content-Security-Policy as written                            |
| The interface in Chrome (`test:e2e`) | 22 scenarios passed, under the site's own Content-Security-Policy, with no error reported by the page                               |

Eighteen browser scenarios ran against the dev mode, with PostgreSQL in the page: a field
added; a field's name and where it appears said; a grant narrowed to the difference; a row
policy written; a refusal shown with its SQLSTATE; a collection made, with a relation and
choices; a many-to-many made in one step; a record written, changed under its version and
found in its revisions; a search and a filter in the address; a record linked to another;
the rows that point at a record counted; the search following a relation; a filter by the
rows a record is linked to; chosen rows deleted together and found in the revisions; alice
held to her grants and the policies; a GRANT of hers that changes nothing shown as
PostgreSQL's warning, and her session kept hers; the navigation pane behind its menu button
at 390px; and a write of hers that PostgreSQL refuses, shown as it refused it. Four ran
against the published site: a sign-in through an issuer and back to the page asked for
(openid-client, against a stand-in issuer that signs its token), the records arriving over a
WebSocket through the relay from a real PostgreSQL engine, a reload starting signed out, a
statement on a login of its own, one statement at a time, with a warning arriving beside its
answer, and the published bundle carrying no in-page PostgreSQL.

Every page was then opened in a browser as the administrator and as alice — the sign-in, the
records of a collection, a record, a new record, a workspace, a collection's model, the grant
editor, users and groups, a role, the activity, the SQL page and the system workspace — and
read against DESIGN.md; the records, a record, the menu and a collection's access were also
opened at 390px. The pages reported no error. `docker compose config` accepted the
Compose file with the settings `deploy local` writes, and `deploy k8s render` produced the
manifests.

Not verified here:

- **A token login against PostgreSQL 18.** The page's OAUTHBEARER exchange was checked against
  a stand-in that speaks that part of the protocol, not against the server and its validator.
  Statements, pooling and transactions were checked against a real PostgreSQL engine behind
  the relay, which signs nobody in.
- **Dex itself.** The sign-in redirect ran against a stand-in issuer, not Dex. openid-client
  checks more of an issuer's answer than the library it replaced; Dex's own answer was not
  put to it.
- **`deploy local up` and a Kubernetes rollout.** No container engine was running: the
  images, the `site` image among them, were not built, and the stack was not started. The
  psql steps the stack runs beside the server were not run there; the same SQL files were
  run on PGlite.
- **psql's own sign-in through Dex**, and every command of docs/operations.md that needs a
  PostgreSQL 18 server: they were written from PostgreSQL's documentation and the previous
  release's validated commands, not run.
- **`doctor.sql`'s reading of pg_hba.conf** on a server with real rules, and `harden.sql`'s
  effect on a hardened cluster's interface beyond PGlite.
- The edge's session cap (Traefik `inFlightReq`, ingress `limit-connections`).
- **A bulk delete refused for a stale version, in a browser.** The version guard of a delete
  is tested in core; the browser scenario deletes rows whose versions are current.
- **Backpressure in the relay** from the browser to PostgreSQL: the code pauses the WebSocket
  while the socket is full, and no test fills it.
- Screens between 390px and 1440px other than those two widths.
- A continuous-integration run: the archive held no workflow.

## November 25, 2026: the rest of PostgreSQL in the interface (3.0.0)

Renames, a field's type and default, owners, a workspace dropped, a role's attributes; the
options of keys and indexes, triggers; default privileges and grants on sequences, functions,
types and the database; views, functions and procedures, types, sequences and extensions;
scripts and plans on the SQL page; the Database page; CSV in and out; full-text search. Verified
with Bun 1.4.5, Playwright's own Chromium and PGlite 0.5.17.

| Check                                | Result                                                                                                       |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| `bun run check`                      | Passed: builds, typechecks, lints, is formatted, and no file is over 200 lines                               |
| `bun test`                           | 105 tests passed, 0 failed, 341 assertions, across 22 files                                                  |
| The new statements, run              | Each kind of statement run in PostgreSQL as the administrator; metadata carried across every kind of rename  |
| PostgreSQL judging them              | A role altered without ADMIN OPTION is refused; a function a trigger still calls is not dropped              |
| The guard                            | An ordinary owner renames, retypes, indexes, adds and disables triggers and views; the history triggers stay |
| The interface in Chrome (`test:e2e`) | 28 scenarios passed, 6 of them new, under the site's own Content-Security-Policy                             |

The six new browser scenarios: a collection renamed from its page, its address following it
and its metadata moved in the statements shown; a field renamed and given a new type; a view
made, reading as its reader; a script of two statements run in one transaction, and a plan
explained; the Database page; the records of a collection saved as a CSV file. The suite ran
with Playwright's Chromium in place of the Chrome the configuration names, which was not
installed.

Not verified here:

- **The Database page against a server.** PGlite holds one session and offers one extension:
  sessions were not listed, ended or cancelled, and no extension was installed, updated or
  removed. `catalog_sessions` and `catalog_extensions` were read, not acted on.
- **Adding records from a CSV file, in a browser.** Reading and writing CSV is tested in core,
  and the import's INSERTs are the record form's; no file was chosen in a browser.
- **Default privileges taking effect** on a collection made afterwards by the role they name;
  the grants were written and read back.
- **Every form, opened as alice.** The new forms were opened as the administrator only; what
  alice is offered follows the same catalog answers (`can_alter`, `can_create`, ADMIN OPTION).
- **The pages read against DESIGN.md** in a browser, at 1440px or 390px.

The earlier validation of 2.2.0, against PostgreSQL 18.7 with pg_oidc_validator and Dex, covered
the database and the deployment files. This remake changed the migration (the views of the
catalog), the Compose file (no installer container; a static `site` image) and the Kubernetes
manifest's placeholders, so that validation does not cover them.

## The style census, on the fourth remake's interface

The census that measured the 3.0.0 interface — every rendered element of every page, with its
computed style, against the tokens in DESIGN.md — was run on the fourth remake's interface,
over forty-seven pages: the administrator, alice and bob, at 1440, 900 and 390, and the
model of a table and of a schema, in their sections. No page
failed, and no page reported an error. It was run five times, as the interface grew: the last
run read the model of a table and of a schema, in their sections, and found nothing new.

| Value off a token | today's interface | the remake |
| ----------------- | ----------------- | ---------- |
| font family       | 1                 | 0          |
| font size         | 1                 | 0          |
| line height       | 4                 | 1          |
| colour            | 1                 | 0          |
| background        | 2                 | 0          |
| radius            | 1                 | 0          |
| height            | 18                | 9          |
| padding           | 14                | 0          |

The runs found four things, and they are fixed: the dialog's title took the browser's black
rather than the studio's, the gutter's button kept the browser's own padding and was a
pixel short of the row's height, there was no token for the line height of a type, and a
document — the rows of a CSV file, a plan of a statement — took the browser's black.

Nine findings are left, and they are not the interface's to fix: Blink does not let an
author set the line height of a `<select>`, not even with `!important`; and the heights of a
pane item, a tab, a gallery card's name, a check's own choice, a text area and the head of a
group are their text's own heights rather than a token's. The census reads a height as a
number and asks whether it is a token's; a height that is a text's height is not.

The pages of the remake were also captured at 1440, 900 and 390 (`.spikes/remake/shots`, kept
beside the repository and not part of it).
None of them scrolls sideways, and none reported an error. Below the design's narrow width the
navigation pane is behind the menu button of the module bar, as it was in 3.0.0.

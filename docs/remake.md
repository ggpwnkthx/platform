# What the remakes replaced

Platform was rebuilt on other people's packages three times now: the plumbing in 2.3.0, the
application layer in 3.0.0, and the interface again in 0.5.0. The premise did not change.

## 0.5.0: the interface on packages, the relay kept whole

The brief: as little of the platform as is reasonable is our own code, the interface is
consistent by construction, the relay stays, and a new example is made from a Keystone
project.

### What does the work now

| What the platform wrote itself (4.0.0)                         | What does it now                                                                        |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Its own kit: frame, controls, dialogs, menus, 991 lines of CSS | Mantine 9, with its notifications and Spotlight; a theme and 83 lines of CSS            |
| A token generator and DESIGN.md's tokens                       | `theme.ts` and `theme.css`, held together by a test                                     |
| A form for each kind, and a store of form state                | React JSON Schema Form with its Mantine theme: one form for rows and kinds              |
| The kinds' tables                                              | mantine-datatable, through one `KindTable`                                              |
| Range selection, TSV paste, a cell menu over react-data-grid   | react-data-grid's own copy, paste and fill handle; the range and the cell menu are gone |
| A textarea for SQL, and a statement splitter                   | CodeMirror with PostgreSQL's dialect; PostgreSQL splits the script itself               |
| The quoting kit                                                | Kysely's `sql` template (already a dependency), behind the same small functions         |
| A CSV parser                                                   | Papa Parse                                                                              |
| The address codec, the unsaved-changes guard                   | TanStack Router's validated search (valibot) and its blocker                            |
| No diagram, no command palette                                 | React Flow with dagre; Mantine Spotlight                                                |
| `bun run deploy` (the deployment CLI)                          | Removed: the deployment files are outside this rebuild                                  |
| The newsroom example                                           | `examples/campaigns`, from a Keystone advertising project                               |
| An activity log: every write as JSON, read by schema owners    | Versions of every row, held apart by PostgreSQL's temporal key (`WITHOUT OVERLAPS`)     |

The relay is unchanged, file for file, with its tests.

### The counts

By `bun run lines`, the newline count of TypeScript, CSS and SQL, formatted by Biome at the
project's own 100 columns.

|                          | 4.0.0 (as received) |      0.5.0 |   Change |
| ------------------------ | ------------------: | ---------: | -------: |
| Relay                    |               1,463 |      1,463 |        — |
| Core                     |               4,127 |      4,123 |      −0% |
| Interface, with its CSS  |              12,750 |      6,335 |     −50% |
| Deployment CLI           |                 693 |          0 |    −100% |
| **Own source**           |          **19,033** | **11,921** | **−37%** |
| Platform SQL             |                 997 |      1,049 |      +5% |
| Tests (unit and browser) |  5,281 (no browser) |      2,389 |          |

Stated plainly, **this is over the plan.** The plan said about 5,500 lines, with 7,000 as the
ceiling, on a relay of about 200 lines. Keeping the relay whole, as asked, puts 1,263 lines
back, so the like-for-like ceiling is about 8,300; 0.5.0 is 11,921, versions included. The miss is in two places:

- **The core was kept, not rebuilt.** Its catalog questions, row queries and statements are
  the product's own logic and no package does them; only the quoting kit, the splitter and the
  CSV parser left it, with 148 lines of dead code. The plan had priced the core at 1,600.
- **The interface is 6,335 against about 3,500.** The kinds (model, access, schema, database)
  are 1,250 lines of declarations, and Biome's formatter writes them long.

### What behaves differently

- **The look is Mantine's**, in one theme. There is no DESIGN.md and no token census.
- **Forms are generated** from JSON Schema, so they are alike and less bespoke.
- **The SQL page sends a script as one query** (the simple protocol): PostgreSQL splits it and
  runs it as one implicit transaction. The platform's own statements are still prepared.
- **A new row is made in its form**, not as a line in the grid; the range of cells and the
  cell's own menu are gone. Copy, paste and the fill handle are react-data-grid's.
- **Join tables and views are kept apart in the pane**, under one heading.
- **Column and table names are said in words** where their owner said nothing.
- **Addresses changed**: `#/data/<schema>/<table>`, `#/schemas/<schema>/tables/<table>`.
- **A site no longer registers column types or renderers**: `extensions` is gone from
  `platform.json`.
- **Every table keeps versions, not a log.** The activity log (`platform.activity`,
  `platform.revisions`) is gone. A trigger keeps the version each UPDATE or DELETE ends in
  `platform.versions`, keyed `(relation, id, period WITHOUT OVERLAPS)`. PostgreSQL has no
  system time of its own (its manual says so and suggests a trigger, and 19 shipped without
  even `FOR PORTION OF`), so the trigger is ours and the key is PostgreSQL's. A version is
  read by whoever may read its row now, and by the table's owners; the log was read by schema
  owners alone. Inserts are not entries any more: a row's first version is its stamp. TRUNCATE
  is refused on a versioned table. The Activity module is now Versions, at
  `#/versions/<schema>`, and a row's versions can be put back into its form.
- **The example's revisions are versions.** `objective_revisions` and its lock are gone; the
  terms are on the objective, and each change of them is a version.
- **The version is 0.5.0**, and the migration's marker says so: install a new database. It
  needs `btree_gist`, a contrib module PostgreSQL ships, for the temporal key.

### Decisions and their evidence

- **RevoGrid was the plan's grid and was dropped**: under `style-src 'self'` it writes
  `<style>` elements and draws nothing. react-data-grid stayed.
- **Mantine passes the policy** with its CSS variables and global classes as files, no
  AppShell, no responsive props and no scroll lock; **CodeMirror** passes in a shadow root;
  **React JSON Schema Form** passes once its validator, which compiles code, is aliased away.
- **Versions are one table, not a history table per table.** A typed copy of each table would
  have to carry the table's column grants and row policies along with every change to them,
  which PostgreSQL can do only through superuser event triggers. One table of JSON versions,
  read through a view that asks the live table as the reader, applies today's row security and
  column rights with nothing kept in step. The temporal key is PostgreSQL's either way.
- **Prisma Studio** (Apache-2.0, embeddable) was surveyed and not used: its writes use
  RETURNING, it reads columns without regard to column privileges, and it writes `<style>`.

## The fourth remake, continued

The plan left ten features of the reference unbuilt, and one decision open. The decision is
closed, with evidence; four of the ten are built, one was already there, and five are not,
and are named here.

### The decision that was open: the component kit

Decision 9 was the component kit: the research for it was stopped, the plan carried no
evidence behind it, and it asked for the work to stop before the kit was built. The research
is now done — the same evidence script, the same criteria, twenty candidates from Radix
Primitives to Shoelace — and it is in `.spikes/survey/candidates-design-systems.md`, beside
the repository and not part of it.

**The kit stays.** Not because the alternatives are bad — Radix is good work — but because
every candidate that passes the rules re-implements the browser's own popover, dialog and
listbox in JavaScript: Radix's four packages that would stand in for our `menu.tsx`,
`popover.ts`, `dialog.tsx` and `chooser.tsx` are 309 lines of ours against 97 kB gzip of
theirs. The kit is built on `<dialog>`, the Popover API and the native `<select>`, under
`style-src 'self'`, with no dependency and nothing injected into the document.

What the research did find is a gap in our own controls: the chooser had the arrow keys
only once the reader was inside its "Find" field, and the walked-to choice was not
announced. The chooser opens with the arrow keys now, says which choice the arrows are on
(`aria-activedescendant`), and the menu walks its own items. The cost of the decision
stands as the report below says: the kit is 2,300 lines of TypeScript and 955 of CSS,
against a guess of 500 to 1,000 for the controls alone.

### What of the ten features is built

| Feature                                              | From               | Now                                                                                                                                                                                                                                                                                |
| ---------------------------------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A table of the rows that point at a row, in its form | Keystone, Directus | The row's aside says what stands on it: the children of every relation that points at it, each opening where it is met. A row the reader may not read is not named.                                                                                                                |
| Revisions with before and after                      | Directus, NocoDB   | The row's aside says what was done to it: each revision, and for each the columns it changed, what they were and what they became.                                                                                                                                                 |
| A matrix of every table's privileges for one role    | Directus           | A third tab on a role's page: every table of every schema, a mark for each privilege — the whole of it, some of it, or none of it — and the row policies that bind the role. PostgreSQL's own answer (`platform.reach`), so a right held through a group or through PUBLIC counts. |
| The chosen rows edited together                      | Directus           | The bar of the chosen rows offers it: one form, one value, and every chosen row that does not hold it yet is changed. The change is staged like any other, one version-guarded UPDATE for each row, and the statements are shown in the bar under the grid before they run.        |

### What is not built, and why

Five of the ten stood as the plan left them, each a feature of its own: range selection
and paste as TSV (280 lines); rows read in windows as the grid scrolls (150); filter groups
with AND and OR (170); a column's label menu — the raw value, copy, clear to null, undo —
and "Set to null" told apart from empty (60); a new row as a staged line in the grid (40).
All five are built now, in the rounds below. The tenth, previous and next in the expanded
row, was already there: the expanded row has it. And the table's own page carries the
privileges held on that table, which is the matrix of a table rather than of a role — the
role's matrix is the one built above.

### The round after that

Five of them are built now: a range of cells, chosen with the shift key and copied as TSV and
pasted as a change that is staged; a filter's groups, where all of a group's conditions are
asked or any one of them is; a cell's own menu, with the value it holds in PostgreSQL's own
words, a copy of it, a value set to nothing — which is not the same as an empty one — and
the change forgotten; a new row made in the grid, staged as an INSERT; and the rows read in
windows, as the reader scrolls towards the end of them.

And a new row is made in the grid: the first line of it is where the reader writes one,
and what they write is staged as an INSERT, shown before it runs like any other change.

And the rows are read in windows: the first window, and another as the reader scrolls
towards the end of what is read. The count of them is said under the grid, and the pager is
gone: the rows of a table are read as they are needed, and not a page at a time.

### The counts, after this round

|                              |     Before |        Now |
| ---------------------------- | ---------: | ---------: |
| Interface                    |     10,013 |     10,483 |
| Core                         |      3,972 |      4,071 |
| CSS                          |      1,185 |      1,217 |
| Tests                        |      6,340 |      6,602 |
| **Own source, with its CSS** | **16,374** | **16,977** |

The counts are the tree at the end of the round, by `bun run lines`: the four commits that
closed it — the rows that point at a row, a role's matrix of privileges, the chosen rows
changed together, and the words that follow them — are in them.

### The counts, after the round that followed

|                              |     Before |        Now |
| ---------------------------- | ---------: | ---------: |
| Interface                    |     10,483 |     11,380 |
| Core                         |      4,071 |      4,127 |
| CSS                          |      1,217 |      1,221 |
| Tests                        |      6,602 |      6,822 |
| **Own source, with its CSS** | **16,977** | **17,942** |

The counts are the tree at the end of this round, by `bun run lines`: the range of cells,
the groups of a filter, the menu of a cell, and the words that follow them are in them.

## The report of the fourth remake

The plan the fourth remake was built from is `.spikes/plan/PLAN.md`, kept beside the repository and
not part of it. This is what it came to:
the counts against the plan's own table, what of the reference shipped and what did not, what
stayed ours and why, and what was not proved.

### The counts, against the plan

The plan's table said what the same product, and the product the brief names, would cost. By
the plan's own method (`bun run lines`: the newline count of `.ts`, `.tsx` and `.sql`, and CSS
counted apart).

|                                      | Today (3.0.0) |    The plan said | What it came to | Against the plan |
| ------------------------------------ | ------------: | ---------------: | --------------: | ---------------: |
| Interface                            |         7,906 |      about 8,050 |          10,013 |             +24% |
| Core                                 |         3,053 |      about 2,975 |           3,972 |             +34% |
| Deployment CLI                       |           483 |              483 |             483 |                — |
| Relay                                |           278 |        about 265 |             278 |              +5% |
| Site build, example, scripts         |           322 |        about 450 |             443 |              −2% |
| **Own source**                       |    **12,042** | **about 12,250** |      **15,189** |         **+24%** |
| CSS, which `lines.ts` does not count |             0 |      about 1,250 |           1,185 |              −5% |
| **Own source with CSS**              |    **12,042** | **about 13,500** |      **16,374** |         **+21%** |
| Tests                                |         3,241 |      about 4,350 |           6,340 |             +46% |
| SQL                                  |         2,136 |      about 2,300 |           2,358 |              +3% |

Stated plainly: **the remake is larger than the plan said, and larger than today.** It came to
16,374 lines of own source with its CSS, which is 21% above the plan's estimate and 36% above
the 12,042 of the interface it replaced. It is outside the plan's own uncertainty (11,500 to
15,500 for the same measure). The core is the largest miss: the plan expected the kinds to be
paid back as data, and the kinds of the model, the access and the row's links cost more than
the plan's estimate of them. The last two slices — the guard, the chosen rows, the column's
own menu and the links of a row in the grid — cost about 1,100 lines of the interface and
about 300 of the tests, which the plan had priced at about 240 and about 60.

### The one decision the plan left open, and what it cost

Decision 9 was the component kit: the research for it was stopped, so the plan carried no
evidence behind it and priced the controls at about 500 lines, with one spike guessing 600 to
1,000 and another at about 400. It is the one figure in the plan that no measurement supported.

The kit came to **2,300 lines of TypeScript and 955 lines of CSS** (`packages/ui/src/kit`),
against a guess of 500 to 1,000 for the controls alone: the top of the guess, twice over, and
the kit carries the frame, the grid, the form controls, the change surface, the marks and the
dialogs besides the controls. The tokens beside it are 127 lines of generator and 230 of CSS,
which the plan had right to the line.

This is the largest single reason the remake came to 16,374 lines against an estimate of
13,500, and it is the cost of a decision taken without evidence, which is what the plan said it
would be. The kit is one directory behind a lint rule, and every page of the interface is
made of it, so it is also the part of the remake that every later slice would have had to
pay for twice if it were ever replaced.

What the remake buys is not lines, and the plan said so: one mechanism instead of two, a page
that cannot be drawn by hand, a stricter Content-Security-Policy, a kind of object that costs
about 80 interface lines where it cost about 123, and the grid the reference asks for.

### What of the reference shipped

Everything the brief named, and nothing it did not:

| From the reference | Shipped                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Not shipped                                                                                                                                                                                                  |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| NocoDB             | Editing in the cell, staged and shown; the gutter with the row's number; the row expanded in a panel beside the grid; group by with counts; resize, reorder, hide and pin; the Columns menu with its count; a column's own menu (hide it, sort by it, filter by it, alter it, drop it); the links of a row chosen in the grid; the gallery, the kanban and the form                                                                                                                       | Range selection and paste; rows read in windows; a filter with AND and OR groups; a new row as a staged line in the grid (Insert opens the row's form); the fill handle; the per-column footer; the calendar |
| Directus           | The module bar, the pane, the header and the aside; the count of the rows in the header; the saved layouts of a table under the table in the pane, each with its own kind (grid, gallery, kanban, form); the revision comparison, in the row's aside                                                                                                                                                                                                                                      | A column's label menu (raw value, copy, clear to null, undo); the layout's scope in the product's own words (it is PostgreSQL's own)                                                                         |
| Keystone           | One contract for a field type, used by the rows and by the catalog's objects alike; every list and item generated from it; the working state of the list in the address; the item page's aside of stamps; the statement bar as the sticky save bar; only the changed fields are sent; the relation chooser, and a row made in place; the delete confirmation that names the item; the unsaved-changes guard; the bar of bulk actions over the chosen rows, beside the taking away of them | "Set to null" told apart from empty                                                                                                                                                                          |

The reference's _code_ is not here: Directus is source-available with licence keys, NocoDB
moved to the Sustainable Use License in January, and Keystone's admin needs Keystone's server.
Their patterns are taken; their code is not.

Everything the brief named is here, and the two that had been left out are here now: the
links of a row are chosen in the grid as well as in the row's form, and a column's own menu
carries what NocoDB's carries — hide it, sort by it, filter by it, alter it, drop it. The
link of a row is written in the join table, as a difference from what the reader saw, and it
is shown before it runs like any other change.

### What stayed ours, and why

- **The row browser, the catalog questions, the statement surface and the guard.** No package
  does them, and the survey found none that does.
- **The quoting kit.** A SQL builder came out 13% larger than today's templates and wrote a
  wrong policy; our own kit writes 87 of 89 statements byte-identically.
- **The token login.** No JavaScript driver speaks OAUTHBEARER.
- **The relay.** No maintained proxy combines WebSocket to TCP, the Origin check, the
  startup-packet gate and direct TLS.
- **The deployment CLI.** Compose's own features and Kustomize would take about 380 lines of it
  away, and no container engine runs here to prove the stack still starts.

### What was not proved

- **Dex itself**, `deploy local up` and a Kubernetes rollout: no container engine was running here,
  so the stack was not started and no manifest was rolled out. The checks build the images and
  run PostgreSQL 18 with its own token validator, so the token login is proved there; and
  `docs/validation.md` says what is not.
- **The crash in Firefox is fixed, and the row of a table is read by axe in both browsers.**
  It was a crash of the browser, not of the page: Firefox's renderer died while axe computed
  the name of a chooser, whose name was `aria-labelledby` over its own descendant. A name
  computed from a control's own descendant is a recursion. The chooser says its name in one
  string now, the same name as before, and the check is made in both browsers.
- The reference's own screens at 900px and 390px were captured for the comparison, but the
  three products are not responsive there: Directus keeps its panel over the page, and
  NocoDB has no model or permissions screen at 390px at all.

## 4.0.0: the interface, on its own kit

The third remake took the application layer from react-admin and Material UI, and gave the
interface back its own building blocks. The pages are drawn by our own kit and by nothing
else; the SQL the platform writes is written by our own quoting kit, so a statement is shown
in one voice before it runs; and the working state of a list lives in the address, so it is
the reader's and is nowhere else.

| What the platform wrote itself                                   | What does it now                                                                                                                                     |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| A page assembled from react-admin's blocks, over a data provider | Our own kit: a grid, a gallery, a kanban, a form, a drawer, a change surface — and a lint rule that refuses an element drawn anywhere else           |
| Kysely's quoting for every statement the platform wrote          | Our own quoting kit, and a table of the kinds of thing PostgreSQL holds: rename, owner, comment and drop are one template each                       |
| A data provider, and the rows of a table read through it         | The reads are ours: `data/rows.ts` reads the rows, their filter, their relations and their groups, and the address says the arrangement              |
| react-hook-form's form state, and a store of it                  | A store of memory per form, and the address for the list's own state                                                                                 |
| Material UI's theme, read from DESIGN.md's frontmatter           | The tokens of DESIGN.md, generated into CSS, and no style written into the document: `style-src 'self'` alone                                        |
| The row's Update, Insert, Delete and CSV import running unseen   | Every write shows its statement first, with its values: an update under the version the reader saw, an insert, a delete, and every row of a CSV file |
| The rows chosen in the grid, deleted together                    | A row is edited in its cell, staged, and marked; the statements are shown under the grid and run in one transaction                                  |
| A row's relations chosen from a list of names                    | A row pointed at opens in a drawer over the page, where the row that points at it is                                                                 |
| react-admin's access-control layer                               | None: what is offered follows the catalog's answers, and PostgreSQL judges every statement                                                           |

### What behaves differently

- **The model is drawn again, and it is whole.** A table is made, renamed with what was said
  of it, given a note and given an owner; a column is made with its type, its emptiness, its
  key, its index, its key to another table, its default and its note, and changed the same
  way; a constraint is made — a unique key, a primary key, a check, a foreign key, an index;
  a join table is made in one step, with its two keys unique together; a policy is changed;
  a table's row security is turned on and its owner held to it; a privilege may be given on
  chosen columns; and what an item says of itself is said in one place, as metadata.
- **The pane leads to the model.** Under the group titled _Schema_ the pane holds the
  schema's own definition, and a table of the schema leads to its own.
- **The kit is the only place an element is drawn.** A page outside it fails the build, and
  the rule cannot be silenced by a comment: a test reads the lint plugins and the comments.
- **The module bar has the Roles module again**, which 3.0.0 had and the first cut of this
  remake left out.
- **A list's state is in the address.** Its columns, their order, width and hiding, its
  filter, its sort, its grouping, its view kind, the page it is on, the group that is open
  and the row opened in place. Saving a layout is an INSERT or an UPDATE the reader is
  shown.
- **A group reads its own pages.** The groups of a table are counted by PostgreSQL, under
  the reader's own rights and the reader's own filter; the count of a group is of the whole
  group and never of a page of it. Opening one puts it in the address, and it reads its own
  page, in its own page, while the other groups stay visible.
- **Every write shows its statement first**, including an insert, a delete, and every row
  added from a CSV file. A write that changes no row — a row that is gone, or held by a
  policy — is a refusal and is said as one.
- **Leaving a page with a change that is not written asks first.** A cell that is edited and
  not run, a row that is chosen to be taken away, a link that is chosen: the page says what
  would be lost, and the reader may stay. The address's own state — the sort, the filter, the
  page — is not leaving, and is never held up.
- **The rows may be chosen, and taken away together.** The grid holds a picker at its left;
  the chosen rows are said in a bar; and their taking away is staged as one version-guarded
  DELETE for each row, shown before it runs, and a row that is gone or held by a policy
  refuses the whole of it.
- **A column has a menu of its own, in its head.** It hides the column, sorts by it, filters
  by it, opens its change in the model, and takes it away — the last of them with its
  statement shown first, as any other change of the model is.
- **The links of a row are chosen in the grid.** The column of the links is a column of the
  grid, and the cell offers the rows it may be linked to; what is added and what is taken
  away is the difference from what the reader saw, and it is shown before it runs.
- **The layout of a table is a row of `platform.layouts`**, under row security: its maker's
  alone, or shared with a role its maker is a member of, or, by the table's owner, with
  everyone who may read the table.
- **`style-src` is `'self'` alone.** No style is written into the document, by the kit or
  by anything else.
- **The version is 4.0.0**, and `migrations/0001_platform.sql` changed: it gained
  `platform.layouts` and the views of the catalog the new pages read, and lost three
  functions nothing called. Install a new database.
- **A CSV file of more than a thousand rows is refused**, naming psql's `\copy`.
- **GRANT on a sequence or a type quotes its schema and name**, where the catalog's text
  was passed through.
- **The destructive button is filled with Danger Red Ink, not Danger Red.** The paper on
  plain Danger Red reads at 4.17 to 1, and the design asks 4.5 of every word it draws; the
  ink reads at 4.82. The design's own law changed, and DESIGN.md says why.
- **Every surface is read by axe, and the census is a test.** The census asks every rendered
  value whether it is a token of DESIGN.md, and holds the pages of the interface to the
  design's own measurements: the rows of every table are 40px, the fields of every form are
  16px apart, and the header of a page is the design's 64px.
- **The sign-in is a page of its own**, with the frame's own main: it is a landmark as every
  other page is, and the people it offers wrap on a narrow screen.
- **The relay holds TLS, and speaks PostgreSQL's protocol to PostgreSQL.** It answers on one
  path, `/pg`, and on no other; it opens the browser's session with TLS, and connects to
  PostgreSQL in TLS with the protocol's own ALPN, checking PostgreSQL's certificate against
  the authority it is given. There is no way to turn that off: the token travels on that
  connection. It reads the startup packet itself, so it knows the role and the database, and
  it answers the OAuth challenge itself, so it knows the token is one PostgreSQL will accept
  and how long it lives. The environment names PostgreSQL the way PostgreSQL names it —
  `PGHOST`, `PGPORT`, `PGDATABASE`, `PGSSLROOTCERT` — and the relay's own are
  `RELAY_ORIGINS`, `RELAY_TLS_CERT`, `RELAY_TLS_KEY` and the rest. Every origin in
  `RELAY_ORIGINS` is an exact https origin.
- **A timeout is said after the login, not in the startup packet.** The packet admits only
  the few fields PostgreSQL's own protocol names — `user`, `database`, `application_name` and
  `client_encoding` — so `statement_timeout` and `idle_in_transaction_session_timeout` are
  said as statements of the session, once it is open.
- **`bun run lines` counts CSS**, and holds each area to a ceiling.

## 3.0.0: the application layer

The first remake left the application layer hand-written, and it grew back. Every page was
assembled by hand from component primitives, so each came out slightly different. This remake
replaced the layer with fewer, higher-level building blocks, and moved everything that a
standard tool already does out of our own code.

| What the platform wrote itself                                                   | What does it now                                                                                                          |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Tables, forms, filters, URL state, reference lookups, paging, page by page       | react-admin: one data provider over the page's own PostgreSQL login, one table, one form mechanism                        |
| A hundred `useState` calls of form state; writes outside TanStack Query          | react-hook-form through react-admin's inputs; every write a mutation                                                      |
| A drawer, a table and a toolbar written for each page of the model and of access | _Kinds_: each thing PostgreSQL holds is one definition, drawn by the one table and changed through the one change surface |
| Colours, sizes and inline styles at the point of use                             | A Material UI theme read from DESIGN.md's own frontmatter; a test refuses a value written anywhere else                   |
| The catalog and access questions, as SQL in TypeScript                           | Views and functions in the migration: psql gets the answers the interface gets                                            |
| A manifest format, and what converged a database on one                          | SQL files, run by psql                                                                                                    |
| `migrate`, `apply`, `model:apply`, `sql`, `doctor`, `lock`, `harden`, `token`    | psql 18, which signs in through Dex itself, and the SQL files in deploy/sql                                               |
| `ui build`, `ui dev`, `ui serve`; a copy of the document for every page          | `vite`, `vite build` and `vite preview` in the site's folder; one document, hash addresses                                |
| oidc-client-ts                                                                   | openid-client, in the page                                                                                                |
| A browser-test harness                                                           | Playwright's own runner                                                                                                   |
| Settings prompts, a YAML parser for the Kubernetes manifests                     | Defaults and `.env`; placeholders in the manifest                                                                         |

The relay, the token login and the SQL the platform writes stayed our own: nothing else does
them. Kysely's schema builder was considered for the DDL and not adopted: it writes keywords in
lower case, and a statement is shown to the reader before it runs, in one voice with the
GRANT, POLICY and ROLE statements it has no builder for.

### What behaves differently

- **Addresses are hashes.** `#/newsroom.articles/<id>` replaces `/data/item?ws=&c=&id=`. One
  document serves every page. Old addresses do not land.
- **The interface is Material UI, not Mantine.** A site's extensions import from
  `@mui/material` and `@platform/ui/extensions`; a field type's input is a react-admin input.
- **The version is 3.0.0**, and `migrations/0001_platform.sql` changed: it gained the views of
  the catalog and lost the upgrade step for earlier installations. Install a new database.
- **A new collection is made first, and its fields are added on its page.** The one-step
  composer of a collection with all its fields is gone.
- **A join table's keys are named after the collections they point at** (`articles`,
  `pitches`), and the table `articles_pitches`.
- **A field that says nothing of where it appears has no metadata row.** Only what narrows
  the default is written.
- **A locked field is shown as its value, not as a disabled input.**
- **The records grid opens newest first.**
- **Who is signed in is said at the foot of the module bar**, with the way out.
- **The guard reads the catalogs, not the statement.** It compares each collection before and
  after an ordinary role's DDL, so a comment, dynamic SQL, a renamed trigger, `DISABLE TRIGGER
  ALL` and `CREATE OR REPLACE TRIGGER` no longer pass it. It also refuses a rule on a
  collection and a child table of one, and a dropped collection leaves a revision of the drop.
- **Hardening hides `pg_group`** as well as the other role catalogs.
- **A GRANT or REVOKE that changes nothing is refused.** PostgreSQL only warns (01007, 01006);
  a change that draws the warning is rolled back and the warning shown.
- **Who may grant and admit is PostgreSQL's answer**: a right held WITH GRANT OPTION, a group
  held WITH ADMIN OPTION, not ownership or CREATEROLE alone.
- **Rows deleted together are each guarded by their version.**
- **The SQL page shows PostgreSQL's warnings and notices**, and Ctrl-Enter runs the statement.
- **The Content-Security-Policy is stricter**: `img-src` no longer allows `data:`, and
  `object-src` is `'none'`.
- **In the dev mode a statement from the SQL page leaves nothing of its session behind**, and
  one that leaves the session another role's is refused.
- **Screens under 900px have the navigation pane**, as a drawer behind a menu button.

### Not carried over

- Manifests, `apply`'s convergence, the `absent` state, the dry-run flag and JSON model
  import. A file is tried inside a transaction that is rolled back.
- `cli token` and every use of a token outside a browser or psql. psql's sign-in needs a
  person at a browser; automation beside the server uses the socket.
- Conditions on a field of the row a relation reaches (`through`), in the interface and in
  core. A filter asks which rows a record is linked to; the search still follows a relation to
  the name on the other side.
- Views of the owner's own beside the three the interface draws, and the backfill of a
  saying to fields that had none.
- What a link carries beside its two keys is not shown in the record form.
- A relation whose key points at a column other than `id` is typed as its value, not chosen
  by name.
- The warning a minute before a sign-in expires, and the page's own history of statements
  on the SQL page.
- The settings prompts of a first `deploy local`, and `deploy local admin`.

### Two remakes, compared

3.0.0 was made twice, independently, and this one took from the other what was better. The
other kept Mantine and wrote its pages by hand over one kit; its interface is 9,160 lines to
this one's 5,243, so the react-admin base stayed. What came over:

| From the other remake                                                       | Where it is now                                                  |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| A guard that compares the catalogs before and after, with its bypass tests  | `deploy/sql/guard.sql`, `packages/cli/test/guard*.test.ts`       |
| `pg_group` hidden with the other role catalogs                              | `deploy/sql/harden.sql`                                          |
| A grant that changes nothing is a refusal                                   | PostgreSQL's own warning, raised by `unchanged` in core          |
| Who may grant and admit, asked of PostgreSQL                                | `can_grant` in the catalog views, `admits` in `platform.session` |
| Version-guarded bulk delete                                                 | `data/provider.ts`, `records/List.tsx`                           |
| Notices and warnings on the SQL page, Ctrl-Enter                            | `packages/core` drivers, `pages/Sql.tsx`                         |
| `img-src 'self'`, `object-src 'none'`                                       | `config.ts`                                                      |
| The dev mode's session kept the person's                                    | `session/inpage.ts`                                              |
| Backpressure from the browser to PostgreSQL; no SNI for an address          | `packages/relay`                                                 |
| Tabs on the model pages; actions in the page header; a pane for each module | `kit/Page.tsx`, `kit/Frame.tsx`, `kit/Pane.tsx`                  |
| Field names above their inputs; one-line rows with pinned actions           | `theme-components.ts`, `kit/Table.tsx`                           |
| The pane on a narrow screen; who is signed in                               | `kit/Frame.tsx`                                                  |
| An empty page that says what emptied it                                     | `kit/Table.tsx`                                                  |

Not taken, and why:

- **Mantine, nuqs and a page written out for each address.** They are the larger interface.
  Both remakes are static files; this one is a single document with hash addresses.
- **CodeMirror on the SQL page.** Seven more direct dependencies for highlighting and
  completion.
- **A relay with no session counters.** It is a hundred lines smaller, and leaves the caps to
  the edge and to PostgreSQL's `CONNECTION LIMIT`. The counters are a tested security
  property, so they stayed.
- **`platform token`, `platform sql` and `platform migrate`.** psql does all three; the CLI
  here only deploys.
- **Kustomize in place of `deploy k8s`.** It would remove about a hundred lines of the CLI
  and the settings that fill the manifest.
- **The one-step collection composer, conditions through a relation, custom views and the
  statement shown under a record form.** Each is a feature this remake cut or never had; none
  is smaller.

## 2.3.0: the plumbing

Platform 2.3.0 was rebuilt on packages other people maintain. The database
is the same — `migrations/0001_platform.sql` is unchanged, so an installation of 2.3.0 needs no
migration — and so are the premise, the commands and the pages. What changed is whose code
does the work.

| What the platform wrote itself                                   | What does it now                                                                                            |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| A PostgreSQL wire client for the page (`packages/pg-client`)     | Neon's serverless driver: node-postgres over a WebSocket, and its pool                                      |
| The token login, twice (page and CLI)                            | One forty-line addition to both drivers (`packages/core/src/token-client.ts`)                               |
| SQL quoting, filters, record queries (`vocabulary`, `data`)      | Kysely, with no driver behind it                                                                            |
| The sign-in: discovery, PKCE, the code exchange                  | oidc-client-ts in the page, openid-client in the CLI                                                        |
| Widgets: grid, form, drawer, toasts, pickers; 3,600 lines of CSS | Mantine, mantine-datatable, lucide; a theme and 200 lines of CSS                                            |
| Routing, loading and reloading what is read                      | React Router, TanStack Query                                                                                |
| A bundler script, a prerenderer, a dev server with rebuilds      | Vite                                                                                                        |
| Argument parsing and help                                        | citty                                                                                                       |
| A relay that counted sessions per address and per role           | A relay that forwards, and counts them only when told to: the edge and PostgreSQL count as well (see below) |
| A terminal layer for questions and progress                      | clack                                                                                                       |

### What behaved differently in 2.3.0

- **Session caps are layered, and the edge's are the ones that count.** Sessions per client
  address are capped by the edge (Traefik `inFlightReq` in the local stack,
  `limit-connections` on the ingress), sessions per role by PostgreSQL's `CONNECTION LIMIT`, and
  stalled logins by `authentication_timeout`. The relay keeps its own caps as well, read from
  `RELAY_SESSIONS_PER_ADDRESS` and `RELAY_SESSIONS_PER_ROLE`; both are 0 — no limit — unless a
  deployment sets them, so a relay with no edge in front of it has no per-address cap of its own.
  `RELAY_SESSIONS_LOGGING_IN`, `RELAY_LOGIN_SECONDS` and `RELAY_TRUSTED_PROXIES` are gone.
- **Styles may be inline.** The Content-Security-Policy's `style-src` gained `'unsafe-inline'`,
  which Mantine needs. `script-src` is still `'self'`.
- **Pages are copies of one document** rather than prerendered one by one. Every address is
  still a real file.
- **A relation's constraint carries PostgreSQL's own name** (`<table>_<field>_fkey`) instead of
  a computed one. Existing constraints are found by their column, whatever their name.
- **A row policy's expression is checked by PostgreSQL alone.** The interface no longer parses
  it first; every statement is still sent as one prepared statement, so nothing can ride along.
- **`deploy local` does not edit the hosts file.** It prints the line to add.
- **Not carried over:** editors for an installation's own metadata keys
  (`registerMetadataKeyEditor`), and the reserved keys' editors under a row of
  `platform.item_metadata` in the record form. Renderers and field types are still registered
  from a site's extensions, now from `@platform/ui/extensions`.
- **The suite is smaller and needs no server.** See [validation](validation.md) for what was
  and was not verified.

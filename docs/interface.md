# Interface

The interface is a static site: our own kit, over the reader's own PostgreSQL login. It has no
server. Every page is assembled from the same few building blocks, so a page cannot be
inconsistent with another — and the building blocks are the only place an element is drawn.

## Pages and addresses

The address is a hash, so one document serves every page with no rewrite rule on the CDN. The
schema in view is part of the address, and every link carries it.

| Address                       | Page                                                                                                                                |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `#/newsroom.articles`         | The rows of a table: the columns in view, their order, width and hiding, the filter, the sort, the grouping, and the page           |
| `#/newsroom.articles/<id>`    | One row: its fields, and the statement that writes it                                                                               |
| `#/newsroom.articles/new`     | A new row: the form, and the INSERT that would write it                                                                             |
| `#/schemas/newsroom`          | The schema: its own definition, its tables, types, views, routines, sequences, triggers, its privileges and its object grants       |
| `#/schemas/newsroom/articles` | The table's model: its columns, constraints and indexes, its privileges, its policies, its row security, its links and its metadata |
| `#/roles`, `#/roles/<role>`   | Roles; one role's memberships, its default grants and its privileges over every table                                               |
| `#/activity/<schema>`         | The revisions of the schema                                                                                                         |
| `#/database`                  | The session, the sessions on it, the tables by size, the extensions                                                                 |
| `#/sql`                       | One statement, as the reader                                                                                                        |

The frame is a module bar (Data, Roles, SQL, Activity, Database), a navigation pane, and the
page. The pane belongs to the module read: in Data it holds the tables of the schema in view,
and under each of them the layouts saved for it, with who may see each; under the group
titled _Schema_ it holds the schema's own definition. The module bar says who
is signed in at its right, and signs out.

The header carries the page's name and, at its right, what the page is for doing. A page too
long to read at once is in tabs, and the tab is the reader's: a table's tabs are Columns,
Constraints and indexes, Privileges, Policies, Row security, Links, Metadata and Definition;
a schema's are Definition, Tables, Types, Views, Routines, Sequences, Triggers, Privileges,
Object grants and Metadata. An input's name stands above it, always.

### The address of a list

The working state of a list is said in the address, and is never saved by itself.

| What                          | In the address                                                                                       |
| ----------------------------- | ---------------------------------------------------------------------------------------------------- |
| What the rows are filtered by | `filter={"groups":[{"any":false,"conditions":[{"column":"status","op":"eq","value":"published"}]}]}` |
| How they are sorted           | the arrangement's own `sort`, or `sort=-created_at` beside it                                        |
| Which page of them is shown   | `page=2`                                                                                             |
| Which view they are shown in  | `kind=grid`, `gallery`, `kanban` or `form`                                                           |
| What the reader arranged      | `view={"columns":[…],"sort":[…],"filter":{…],"groupBy":"status"}`                                    |
| What the reader looks for     | `search=budget`                                                                                      |
| The group that is open        | `group={"key":"published","page":1}`                                                                 |
| The row opened in place       | `expanded=<id>`                                                                                      |

The conditions of a filter are in groups: every group is asked, and within a group all of
its conditions are asked, or any one of them is (`"any":true`). A column may carry several
conditions in a group, and a group may carry one condition on a column. A condition is said
once in a filter: one that is already there is not said twice.

A column of the arrangement carries its width, whether it is hidden, and whether it is
pinned: a pinned column stays at the left of the grid, whatever is scrolled.

The arrangement is JSON in the hash, percent-encoded: two conditions and seven columns are
about 330 characters. A group that is open reads its own pages from PostgreSQL, and the
table's own page is its own: the group's page is said in the group, and the table's in
`page`.

## The building blocks

All of them are in `packages/ui/src/kit`. A page is made of these and nothing else: the lint
rules refuse an element drawn anywhere else, and a test refuses the rule being silenced.

- **Shell** and **Page** — the one frame (module bar, pane, page), and a page as a heading
  (title, actions) and a stack of sections.
- **Grid** — the one grid: `react-data-grid` with our own columns. A cell is drawn by the
  column's own type; the gutter at the left is the row's number and its handle, and the
  button in it opens the row. A group of rows is a head in the grid, with the name of the
  group and the count PostgreSQL counted in it. A range of cells may be chosen with the
  shift key, copied as TSV, and pasted as a change that is staged; and a cell has a menu
  of its own, opened with the context menu of the browser or with the key that opens a
  menu everywhere else.
- **Gallery**, **Kanban**, **FormView** — the other three ways of seeing rows: cards of
  text, columns of stacks, and one row at a time. A stack of the kanban reads its own page
  of its own group, so the cards of a stack are the rows of that group.
- **Expanded** — the row opened in place, under the grid, with the reader stepping through
  the page from it.
- **Change** — the one way a change to the model or to access is made: a drawer holding the
  form, the statements the form writes, shown before the button that runs them, and
  PostgreSQL's answer. What runs is what is shown, in one transaction, as the reader.
- **Statement**, **Refusal**, **Empty**, **Section** — the SQL figure; a refusal in
  PostgreSQL's words with its SQLSTATE; an empty place and why; a section with a hairline.
- **Button**, **Input**, **Text**, **Select**, **Check**, **Chooser**, **Menu**, **Dialog**,
  **Drawer**, **Tabs**, **Toast**, **File**, **Download** — the controls, all of them the
  browser's own, sized and coloured by DESIGN.md's tokens. The chooser opens with the arrow
  keys and says which choice the arrows are on; the menu walks its own items with them.
- **Privilege**, **ItemMark**, **RoleName**, **Mono**, **Tag** — the marks of
  [DESIGN.md](../DESIGN.md), and the lock of a column the reader may read and not write.
- **Pointing**, **Revisions** — what stands on a row, and what was done to it.

A column the reader may read and not write carries a lock, in the grid and in the row's
form; a column they may write and not read is an empty cell that takes a value.

## The list's own controls

Under the header of the page is a row of the list's own controls: what the reader is
looking for, which columns are in view, what the rows are filtered by, how they are
sorted, and what they are grouped by. Each of them is said in the address, with the rest
of the arrangement.

- **The search** is across the columns the reader may read, and across the names of the
  rows a relation reaches. It is said in the address, but not on every keystroke: the rows
  are read again when the reader stops.
- **The filter** is a condition of a column, an operator and a value. A condition is a
  pill of its own, and may be taken away. The operators are the column's own. The
  conditions are in groups: every group is asked, and within a group all of its
  conditions are asked, or any one of them is.
- **The sort** is a column and a direction; the count of it is said beside the menu.
- **The group** is a column, and the groups of it are counted by PostgreSQL under the
  reader's own rights and the reader's own filter. A group that is open reads its own
  pages, in its own page of the address, while the other groups stay visible.

## Kinds

Everything PostgreSQL holds beside rows — a column, a constraint, a row policy, a grant, a
role, a type, a view — is a _kind_ (`definitions/kinds.ts`): how its rows are read, how they
are drawn, what its form asks, and the statements a change is.

```ts
export const policies: Kind<PolicyRow> = {
  name: 'policies',
  noun: 'policy',
  title: 'Row policies',
  note: 'The rules that hold a table’s rows to the reader…',
  async read(db, where) {
    return await readPolicies(db, where.schema, where.table ?? '')
  },
  key: (row) => row.name,
  columns: [{ source: 'name', label: 'Policy' }, …],
  fields: [{ name: 'name', label: 'Name', kind: 'text' }],
  create: (form, where) => [policyStatement({ … })],
  remove: (row, where) => [dropPolicyStatement(where.schema, where.table ?? '', row.name)],
}
```

`<KindTable kind={policies} where={{ schema, table }} />` is then the whole of a section: the
table of them, the add action, the change and remove actions on each row, and the change
surface. PostgreSQL judges every statement; the interface offers only what the catalog says
may be offered.

## How the page reaches PostgreSQL

`session/connect.ts` opens the reader's login: Neon's serverless driver — node-postgres over a
WebSocket — with the token login added by `packages/core/src/token-client.ts`. A pool of two
keeps the login open; a transaction takes one to itself; the reader's own statement on the SQL
page runs on a login of its own. Every query is prepared, so a second statement in the text is
refused by the server (42601).

`data/rows.ts` reads rows with their filter, their search and their relations, under row
security, and writes them without RETURNING: an update is guarded by the version the reader
saw, and a write that changes no row is a refusal and is said as one. `data/groups.ts` reads
the groups of a table by PostgreSQL, under the reader's own rights and the reader's own
filter: the count of a group is of the whole group, and never of a page of it, and the key of
a group is the text of the column, so the condition that finds the rows of that group is the
same text the group is named by.

`run` executes the statements of a change, and undoes them all if PostgreSQL warns that a
GRANT or REVOKE changed nothing.

The SQL page runs the reader's own statement, as the reader: a script is cut at the semicolons
that end a statement — not inside a string, a quoted name, a dollar-quoted body or a comment
(`core/src/sql/split.ts`) — and each is sent on its own, prepared, in one transaction that a
refusal undoes. Explain shows a statement's plan; with ANALYZE it runs the statement, measures
it and rolls it back.

The grid saves what is in view as a CSV file: the columns the reader may read, in the order
the reader arranged them, under the filter and the sort shown, up to 10,000 rows. A CSV file is
added to a table by matching its columns to the columns the reader may write, by name; each
row is then an INSERT as the reader, in one transaction, shown with its values before it runs,
and an empty cell gives nothing so the column's default applies. A file of more than a
thousand rows is refused, and psql's `\copy` is named.

The Database page lists the sessions on the database (what another role's session runs is
PostgreSQL's to show: to that role, and to pg_read_all_stats), with a statement cancelled
where PostgreSQL lets the reader; the tables the reader may reach by size, with VACUUM,
ANALYZE and REINDEX where they own it or hold MAINTAIN; and the extensions the server offers,
installed, updated and removed by whoever PostgreSQL lets.

The bar of the chosen rows offers three things: the rows are taken away, the choice is
forgotten, and the rows are **changed together** — one form, one value, and every chosen
row that does not hold it yet is changed. The change is staged like any other change in
the list, one version-guarded UPDATE for each row, and the statements are shown in the bar
under the grid before they run.

The grid names the rows a row is linked to, and the row's form holds them as a chooser
that keeps the ones it has. A row pointed at is met where the row that points at it is: it
opens in a drawer over the page, with the fields the reader may read.

The row's aside says what is known of the row: its id, its version, who made it, **the rows
that point at it** — the children of every relation that points at it, each opening where it
is met — and **its revisions**, each with the columns it changed, what they were and what
they became. A row the reader may not read is not named, and a relation with nothing behind
it says nothing.

A role's page has a third tab, **Privileges**: a matrix of every table of every schema, and
for each one a mark for each privilege — the whole of it, some of it, or none of it — and the
row policies that bind the role. The answer is PostgreSQL's own (`platform.reach`), so a
right held through a group, or through PUBLIC, counts, and the page is not a permission
evaluator of its own.

The interface holds no permission of its own. There is no access-control layer: what is
offered follows the catalog's answers (`can_select`, `can_insert`, `can_update`, `can_alter`,
`can_grant`, and the roles the session says the reader `admits` to), and a refusal is shown
as PostgreSQL said it.

## Sign-in

Authorization code with PKCE against the one configured issuer, by openid-client in the page,
as a public client. The token is held in memory and handed to PostgreSQL inside the login.
sessionStorage holds the PKCE verifier across the redirect and is cleared when the page
returns. The store is a store of memory, and a reload starts signed out. The address the
reader was on is held in the hash, and put back after the issuer answers: there is no query
parameter that names a place to go.

## Building a site

A site folder builds the interface:

```ts
// vite.config.ts
import { site } from '@platform/ui/vite'
export default site(import.meta.dirname)
```

| Command, in the folder          | Result                                                                              |
| ------------------------------- | ----------------------------------------------------------------------------------- |
| `vite`                          | The dev mode, served: PostgreSQL in the page, installed with the folder's SQL files |
| `vite build`                    | The published site in `.dist`: no in-page PostgreSQL                                |
| `vite build --mode development` | The dev mode as files                                                               |
| `vite preview`                  | The built folder, served with its headers                                           |

The build writes `config.json` (issuer, client, claim, relay, database) and `_headers` beside
the pages, from PLATFORM_ISSUER, PLATFORM_CLIENT_ID, PLATFORM_CLAIM, PLATFORM_RELAY_URL,
PLATFORM_DATABASE_NAME and PLATFORM_STATEMENT_TIMEOUT_MS. A deployment may replace
`config.json` without rebuilding. Two modules are provided by the build:
`virtual:platform-site` is the site's extensions and, in the dev mode alone, the in-page
PostgreSQL; `virtual:design-tokens` is DESIGN.md's own frontmatter.

## The browser surface

`_headers` carries a Content-Security-Policy of `default-src 'self'`, `script-src 'self'`,
`style-src 'self'`, `font-src 'self'`, `img-src 'self'`, `object-src 'none'`,
`connect-src` limited to the site, the issuer and the relay, `frame-ancestors 'none'`,
`base-uri 'none'` and `form-action 'self'`, with nosniff, no-referrer and HSTS. Only the dev
mode adds `'wasm-unsafe-eval'`, for the in-page PostgreSQL. Fonts are bundled, so the pages ask
no third party for anything. The styles are files: no style is written into the document, and
the rule that says so is a lint rule, not a habit.

## Dev mode

`bun run dev` serves the newsroom example with PostgreSQL 18 inside the page (PGlite),
installed with the real migration and the SQL files the folder's `platform.json` lists. The
page is the identity provider: the people offered are the roles that may sign in, read from
the in-page database, and choosing one makes the session theirs with `SET SESSION
AUTHORIZATION`. The data is kept in IndexedDB across reloads, and a change to any installed
file starts a fresh database. None of it reaches a published build.

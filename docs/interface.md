# Interface

The static interface runs under the reader's PostgreSQL login. The command palette
opens with Ctrl+K or Command+K and finds accessible data, model pages, roles, dashboards,
and tools.

## Pages

The router stores page addresses after `#`, so the static host can serve one document
for all pages.

| Address                                                    | Page                                                                                                       |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `#/data/campaigns/objectives`                              | Table data in a grid, gallery, or kanban.                                                                  |
| `#/data/campaigns/objectives/<id>`                         | Row form, related rows, and row history.                                                                   |
| `#/data/campaigns/objectives/new`                          | Form for a new row.                                                                                        |
| `#/admin`                                                  | Administration overview: who you are, the server, and counts of what it holds.                             |
| `#/admin/sessions`                                         | Who is connected and what they run.                                                                        |
| `#/admin/roles?role=<role>`                                | The roles, and one of them over the list: what it holds on each table, its members, its default grants.    |
| `#/admin/schemas/campaigns?tab=views`                      | One part of a schema: its tables, types, views, routines, sequences, triggers, privileges or other grants. |
| `#/admin/schemas/campaigns?table=objectives&part=policies` | A table over its schema: columns, constraints, indexes, privileges, row security, and triggers.            |
| `#/admin/schemas/campaigns/diagram`                        | Tables and foreign keys: each key from the column that holds it to the column it points at.                |
| `#/admin/storage`                                          | Table sizes, dead rows, VACUUM, ANALYZE, and REINDEX.                                                      |
| `#/admin/extensions`                                       | Extensions offered and installed.                                                                          |
| `#/dashboards`                                             | The dashboards the reader may see: their own, those shared with them, and the rest for an operator.        |
| `#/dashboards/<id>`                                        | One dashboard: what it is called, and the widgets it is made of.                                           |
| `#/dashboards/new`                                         | The builder, for a dashboard that is not made yet.                                                         |
| `#/dashboards/<id>/edit?widget=<id>`                       | The builder, for a dashboard as it is saved, and the settings of the widget that is open.                  |
| `#/sql`                                                    | PostgreSQL script editor and results.                                                                      |
| `#/settings`                                               | What the reader has chosen for themself: the colour scheme, the time zone, and the page they start on.     |

The header holds the Data, Workflow and Dashboards modules; SQL and Admin are in the menu
under the name of the person signed in, under the server's version, and **Settings** is
beside **Sign out** at its foot. `#/` is the page the reader chose to start on ([Settings](#settings)), and
`#/data` is the first table they may read, which is where the header's **Data** leads. Data holds the rows of
tables and of views alike, at the same `#/data/…` addresses. Its pane lists a schema's
tables, with its link tables folded under "Link tables", then its views, plain and
materialized, under a heading of their own: a view is marked with an eye before its name,
where a table has a table's mark, and a view that takes new rows as a table does (see
below) is listed with the tables. Each part is in the order of the names as they are shown.
A part is left out where the reader may read nothing of its kind, and a schema opens on a
view when a view was open. The pane is a panel of its own: the schema picker at its head
and the heading of the part in view stay while the list scrolls. The list page is drawn
without a heading of its own — the pane says which relation is open — so that the rows
begin under the toolbar; the heading is kept for those who read a page by its headings.
The Admin pane groups the administration into the server (sessions, storage,
extensions), access (roles), and each schema's model. Under the schema that is open it lists what
the schema holds — each part with how many of them it holds — and the diagram of its keys; the part
is in the address (`?tab=`), so a link to a part is the reader's own, and an address that names no
part opens on its tables. The addresses from before it — `#/database`, `#/roles/<role>`, and
`#/schemas/…` — lead to the same pages under it.

## The workflow

**Workflow** is a module of its own beside Data. It says what the database does by itself,
and how its tables, views and functions depend on each other. It is one board of three
columns: the flows there are to read, the steps of the one that is open, and the details of
one step.

A _flow_ is one thing that starts and everything it leads to. Nothing about it is kept by
the platform: a flow is a reading of the objects PostgreSQL already holds, and one object
may belong to as many flows as lead to it.

The first column lists the flows, and a box above them narrows the list to what is named
so. _Needs attention_ holds the starts that are not simply working: a last run that failed,
a start switched off or paused, a job that has never run. They are not listed again below,
so that a flow that wants a look is found at the top, and once. _Starts by itself_ holds
the other scheduled jobs, triggers, event triggers and subscriptions, said as the sentence
it starts with — _before insert on audience_tags_ — with how many steps it leads to;
_Nothing starts these_ holds the functions and procedures nothing is known to start. Where
the server schedules jobs and has run them, _Latest runs_ lists the last few. The middle
draws the open flow's steps from the top down, from what starts it to what it touches. The
third is the details of one step, beside the steps it is of.

The head of a flow says what starts it, when, and how long it is, and does to it what may
be done to it: a job paused, resumed or run once, a trigger switched off. The first of
these is a button and the rest are under More. Each is a statement shown before it runs, as
the reader. What takes a start away — a trigger switched off, a job unscheduled — says
above its statement what depends on it: what follows it, and what nothing else would start
once it is gone. Nothing of that is kept by the platform; it is read from the same graph
the page draws, at the moment the change is shown.

A step's details have up to four parts, in the order they are wanted: what it is short of,
what may be done to it, what it is connected to — _Uses_ and _Used by_, each a way to that
step — and its definition, which is long and so is shown when it is asked for. A job's
details list its runs, each with how it ended, when it started, how long it took and what
it said, in full. What a function takes and gives, and what its owner said it is for, are
said above them.

The cards are what PostgreSQL holds, and the lines say how each connection is known. A
solid line is known to PostgreSQL — what a view reads, what a trigger fires on and calls,
what a publication carries. A dotted line was added by hand for a routine, in
`platform.workflow_edges`. A dashed line was read from a routine's code or a job's command,
which is a reading and not a fact: the code is read when the page opens, by a parser fetched
with this page alone, and a routine that builds its SQL when it runs is marked _dynamic_
rather than guessed at. The legend under the steps says which is which, and only for what
the drawing holds: a flow of triggers and functions joined by what PostgreSQL records has
one line to explain and not three. In a step's details a connection that is not known to
PostgreSQL says so beside its name, and a link added by hand may be taken away from there.

A card under the pointer keeps what it is connected to in sight and puts the rest out of the
way. Clicking a card opens its details. The view is fitted to the flow; one too tall for the
page starts at its top, at a size a card can be read at, and is given the controls to zoom
and to fit it again — and a map of itself, where it holds more than a dozen cards. Cards
are not moved and nothing is saved of where they sit: a flow is drawn as the database says
it is.

## Who may make or change a workflow

The flows are the same for everyone, because they are what PostgreSQL holds. What may be
made or changed is not. Whoever may create in a schema or alter a table (`mayAdjust`) is
offered **New**, the **+** under a step, and what may be done to what starts a flow;
whoever may neither reads the same board, and is offered nothing to do.

## What a workflow is short of

`workflow/gaps.ts` says what a step is short of: a procedure no job runs, a trigger function
no trigger uses, a routine nothing is known to touch. A step's details offer each as a form
already filled in. The whole list is **Admin** > **Workflow**, shown to whoever may make
something of the workflow and to nobody else: the administrator's work list, each row a way
to the step it is short of.

## Add to a workflow

The page makes what it draws. **New** offers a scheduled job, a trigger, a function or
procedure, a view, a publication, and a manual link — a record of what a routine reads,
writes or calls, for when that cannot be worked out from its code. Each is a form drawn from
what the catalog says the reader may name — the tables they may alter, the schemas they may
create in, the routines that return `trigger` — and each comes to statements that are shown
before they run, as the reader. What the reader may not make is named, and not offered.

The same forms open already filled in from two other places. The **+** under a step of a
flow offers only what may follow that step, and fills the form from it: a trigger on that
table, a view over it, a publication of it, a job that calls that procedure, a manual link
for that routine — and nothing after a step that starts a flow rather than being one. A
suggestion in a step's details offers what that step is short of.

## The dashboards

**Dashboards** is a module of its own beside Data and Workflow. A dashboard is a row of
`platform.dashboards`: a name, notes, whom it is shared with, and a definition that holds
its widgets. Nothing of what a widget shows is kept: each names the relation it is drawn
from and the columns it asks of, and every reader's own PostgreSQL answers, with the rows
their row security lets them see.

`#/dashboards` lists the dashboards the reader may see — their own, those shared with them,
and, for an operator, the rest — and the pane beside a dashboard lists the same. The list
is what PostgreSQL's policies allow: a dashboard is its maker's, and is read by the members
of a role it is shared with, or by everyone where it is shared with PUBLIC. A reader who may
not read every relation and column a dashboard names is not shown it at all, so that nothing
in its definition — a filter's value, a widget's name — tells them of a column they may not
read. A card of words names no relation, and is shown to all it is shared with; a link in
it names a relation, and is shown to those who may read that. A dashboard that names a
table or a column that is gone is its maker's and an operator's alone until it is mended.

`#/dashboards/<id>` draws one dashboard: what it is called, what it is for, who made it and
whom it is shared with, and its widgets on twelve columns, each as wide as it asks to be.
Where there is less room a widget narrows to half the board before it takes the whole of it,
so that two still stand side by side on a narrow window, and on a phone each takes the whole
width. The widgets draw themselves one at a time, so that a dashboard of charts stays
answerable while it is read. **Copy** makes the reader a dashboard of their own from this
one — a shown statement, shared with nobody until they say otherwise — and **Edit**, for its
maker and for an operator, opens the builder.
Sixteen kinds are drawn:

- a **stat** is one number, or several: what each of its metrics comes to over the rows its
  filter allows — a sum, an average, a minimum, a maximum, or a count of the rows. A line may
  be drawn behind the number: its first metric by the periods — the day, the week, the month,
  the quarter or the year — of a column of moments.
- a **KPI row** is several numbers side by side, each of the rows its own filter narrows it
  to.
- a **progress** is one number against a target, and how much of the way to it is filled.
- a **change** is one number since the period began, against what it came to over the same
  stretch of the period before: a month three days old is held against the first three days
  of the month before. The periods are cut from PostgreSQL's own clock, and the widget says
  which way is better.
- a **ratio** is one number as a share of another, each of the rows its own filter narrows it
  to.
- a **table** is the rows its filter, order and bound allow, in the grid every list is drawn
  in: searched, filtered, sorted, grouped and exported where they are, as the rows of a table
  are by PostgreSQL. The first cell of a row that has a key is a link to that row's page. The
  reader's own arrangement of the columns is kept with their settings, and changes nothing of
  the dashboard.
- a **recent** list is the newest rows, one line each: what a row is called, which leads to
  its page where it has one, and how long ago it belongs.
- a **bar**, a **line** or an **area** draws what the metrics come to for each group of a
  column, and for each of the series a second column splits the groups into. Each group is
  one place along the bottom, in the order the widget asks for: as the groups are named, or
  by what one of the metrics comes to. A bar may stand on the one before it, and may run
  across the card where the names are long; an area may stand on the one before it.
- a **pie** is of one metric: a slice for each group, drawn as a ring where it is asked for,
  with the whole of it in the middle.
- a **heatmap** is each group of a column as a row and each of its series as a column: the
  shade of a cell says how much of the most it holds, and the cell says what that is.
- a **pivot** is the same groups as a table, with the whole of each row and column where what
  is added up may be added up — a count or a sum.
- a **histogram** is how the values of a number column are spread over equal buckets between
  the lowest of them and the highest, one bar for each bucket.
- a **scatter** plot is a point for each row, at the two numbers it holds, named by what the
  row is called and split into series where a column says so.
- a **text** card is words, and a link: to a relation, or to another dashboard the reader may
  read. It is drawn from no relation, and is read by everyone the dashboard is shared with.

A chart is one picture to those who do not see it, and says in words what it shows: what it
is of, how many groups it holds, and which of them is the largest. Its colours are the
theme's own, and nothing of it is animated. A value that is not there — the sum of no rows —
is not drawn as a zero: a bar has no height, and a line passes over it. A histogram and a
scatter plot are pictures in the same way, and say what they show: the buckets and the
fullest of them, or the points.

A widget the interface cannot read, or of a kind it does not draw, says so where it stands,
and the rest of the dashboard is drawn.

Each widget's card has a panel of what may be done with it. A widget is drawn at full
screen, as large as the page. A chart says there how it is drawn: whether it has a legend,
the lines its marks stand on, and the tip that follows the pointer. A reader's choice is
their own — it is kept with their settings in the database, as a choice of colour scheme or
time zone is, and the dashboard is not written to; a choice that says what the widget was
saved with is no choice, and is kept as nothing. In the builder the same choice is the
widget's own, and is saved with the dashboard.

**Your filter** narrows a dashboard for the reader who opens it: a relation the dashboard is
drawn from is chosen, and the conditions its rows are held to are made as any filter is, of
the relation's own columns. Every widget drawn from that relation then shows the rows that
answer them, as well as its own filter, and the page says which relations are narrowed and
by how many conditions. A filter of a reader's own is kept with their settings, as the way
they draw a chart is, and is written to no dashboard: it follows the reader to the next
browser, and **Give it up** takes it away. The builder draws the widgets as they are saved,
and not as a reader has narrowed them.

### Make and change a dashboard

**New dashboard** opens the builder for a dashboard that is not made yet, and **Edit** — for
its maker and for an operator — opens it for one as it is saved. The builder holds what the
dashboard is called, its notes, whom it is shared with, and its widgets, each drawn as it
would be. Nothing is written as it is made: the draft is the builder's own until **Save**,
which is a change like any other — said in words, shown as the statement it is, and run as
the reader. The first save makes the dashboard; every save after it changes the dashboard
under the version it was read at, so that one another session has saved since is not written
over. **Discard changes** gives the draft up for what is saved, and **Remove** takes the
dashboard away. The builder says how many changes are not saved, and the browser keeps the
draft beside the dashboard — under the version it was made from — so that a page closed or
loaded again mid-way finds it, and says so. A draft of a dashboard that has been saved since
is not offered. Nothing is said to be wrong with a draft nobody has begun, and nothing is
offered to throw away: what is wrong, and what may be thrown away, is said of a draft that
has been changed. What a save will do is said in the same lines the builder counts — a
dashboard that is not made yet is said to be made with each of its widgets.

A widget is made and changed in a drawer of its own, whose open state is in the address
(`?widget=`), so that going back closes it. It names the relation it is drawn from — a table
or a view the reader may read — and the filter that holds its rows. The filter asks the
relation's own columns: a key is asked of its own column, and the rows it points at are
picked by name, where a condition on the rows a relation reaches would name a column of
another table, which a dashboard may not. A stat adds up one or more metrics: a count of the
rows, or a sum, average, minimum or maximum of a number column, and may name the column of
moments and the period a line behind the number is drawn from. A KPI row and a ratio add up
metrics too, and each metric may be narrowed to rows of its own. A progress is of one metric
and a target. A change is of one metric, the column of moments that says which period a row
belongs to, and the period. A table names the columns it shows, the column it is ordered by,
and how many rows it reads; where it names no column it shows every column a list shows. A
recent list names the column of moments it is newest first by, and the column that names
each row. A chart names the column its groups are named by, the column that splits each
group into series where it is split, and the order the groups are drawn in; a pie is of one
metric, and a heatmap and a pivot are split into series and are of one metric. A histogram
names the number column it spreads, and over how many buckets. A scatter plot names the two
number columns a row is drawn at, and what names a point and splits the rows into series
where it is asked. A card of words says what it says, and where it leads. A widget that
cannot be read is kept as it was saved: it may be moved and taken away, but not changed
here.

Beside its settings, a widget's card in the builder offers what may be done with it: a
second one of the same kind is made beside it (**Duplicate**), it is moved earlier or later
in the order the widgets are drawn in, its width is made narrower or wider, or it is taken
away. A widget that is taken away may be **put back** until the draft is saved or thrown
away. Each is a change to the draft, and is said in words when the dashboard is saved.

The widgets are arranged by hand as well as from the panel. Each card has a handle, which is
dragged to another place on the board — the widget takes the place of the card the pointer
is over — and an edge, which is dragged to make it as wide as the column the pointer is over;
the twelve columns of the board show through while a widget is held. The handle and the edge
take the arrow keys for the same: left and up are earlier or narrower, right and down are
later or wider, and the edge takes Home and End for the whole of the board and the least of
it. A widget's name is changed where it stands: the name is clicked, Enter or leaving the
input keeps what was written, Escape leaves it as it was, and a name of nothing is not kept.

A widget is drawn as it is made: while its drawer is open, its card on the board shows what
the drawer holds, so that a kind, a relation or a metric is seen as it is chosen. What the
drawer holds is the builder's own until **Done**, and is in the draft only then; closing the
drawer leaves the widget as it was. Closing it by anything else — Escape, its close button,
**Cancel**, the back button — asks what is to become of what it holds, rather than losing
it: it may be kept, which is what **Done** would have done, or thrown away. What may not be
kept says why, and is kept only when it is whole. What is wrong with a widget is said once
the widget has been begun, beside the actions that are held at the foot of the drawer, which
stay in reach however little of the form the window shows.

Sharing is chosen in the builder: nobody, a role the maker is a member of, or — for an
operator — everyone. A sharing the maker may no longer make is shown as it is, so that it
may be taken away.

## Browse and edit rows

The list address carries search, filters, sort order, grouping, view, and column
preferences. Filters support groups with all or any conditions. A condition on a
relation may be asked of the rows it reaches: of their keys, which a picker offers by
name, or of their own columns — only the columns the reader may read — with
`has_any`, `has_none` or `has_all` saying how many of the rows reached answer it. A
column of theirs may be a relation too, and is followed in turn: a condition's `where`
may hold a `where` of its own, three relations deep (`maxHops`) and no deeper. Tables
point at each other in rings, so the limit is what ends a condition: the address is read
to that depth, the panel offers no relation past it, and the core refuses one. The
filter panel writes a value with the input of what the column holds — a choice, a number,
a day, a picker of rows — and a condition is in the address only once it holds a value.
The grid reads 100 rows at a time, and works as a spreadsheet does.

**Cells.** A click writes in a cell where the reader may write it: the grid asks the catalog
for each column and row, so a cell the reader may not write is only chosen. Enter finishes
a cell, Escape leaves it, and a double-click or Enter on a cell that may not be written
opens the row's page. A cell is written with the input of what the column holds: words, a
number, a choice, the row a key points at (looked for by name), a JSON document, a list of
words. A column that is not written in the grid — computed, kept by the platform, made
read-only by its owner, a link table's rows, or one the reader may not change — is marked
with a lock in its heading, which says why. The heading also carries a mark of what the
column holds. Numbers and moments are drawn as they are read; what a cell holds is in its
own words, which is what a copy, a search and a CSV hold, and what the cell's tooltip shows.

**Rows.** There is always an empty row at the end, set apart from the rows read, in which a
new row is written; a table the reader may not add to has none. Rows are numbered down the
side, and a row's **Open** button leads to its page.

**Blocks.** What is copied from a spreadsheet pastes over the rows and columns it covers,
from the cell it is pasted on; past the last row it makes rows. Shift-click, or shift and
the arrow keys, chooses a range of cells: the bar under the grid says how many are chosen
and what the numbers among them come to, Ctrl+C copies the block, and Delete empties the
cells of it that may be written. The fill handle fills a column down.

**Changes.** An edit is staged: nothing is written until the reader reviews and runs the
SQL. A staged cell is marked, and the bar under the grid says what was changed, in words —
the row, the column, what was there and what is there — and each change may be put back on
its own. Ctrl+Z takes the last change back and Ctrl+Y makes it again. The changes of a
table wait with that table: another table may be opened and the changes are still there,
marked in the pane beside the table's name. The row form, the gallery and the kanban write
through the same review.

**Headings and what a list is held to.** A column's heading sorts by it, and its menu sorts
it either way and holds values out: the values of the column among the rows in view, each
with how many rows hold it, are ticked, and what is unticked is one condition of the same
filter the panel beside the search box builds. **Filter this column…** opens that panel. The
search box says which columns it looks in. Under the controls, what the list is held to is
said in words and taken off with a click: each condition, the search, and the order — which
for a table includes the order it opens in.

The gallery shows cards. The kanban groups them by a column and proposes an update when a
card moves.

A view's rows may be changed and removed where the reader holds the privilege. New rows
are added to tables. A view with an enabled `INSTEAD OF INSERT` trigger was written to
take them, as those of `deploy/auth/manage.sql` are: it takes new rows, and is listed
with the tables rather than the views.

Saved layouts can be private or shared according to [database policies](access.md). **Save
this layout…** is in the Layouts menu.

CSV export uses the current query and holds every row it answers with, in the columns in
view and the order shown: the rows are read through a cursor, a batch at a time, and written
to the file as they are read. An export that cannot finish writes nothing rather than a
part, and says what ended it. CSV import matches writable column names, and shows what it
matched, what it left out and why, and the first rows, before one insert per row is run —
up to 1,000 rows. The rows are added together or not at all, and a row the database refuses
is named by its place in the file.

Row forms are generated from catalog metadata. A foreign key can offer a searchable
reference and a join table can offer a multi-select. A JSON column is drawn by a JSON
editor, and the document is kept as it is. Read-only fields remain visible
where the caller may read them. On a versioned row, edits use the version the reader
saw. Loading an earlier version fills the writable form fields. Saving it is an
ordinary reviewed update.

## What a write shows

Every write passes through one dialog. Where the interface can say what the change does in
words — a row's cells changed, a row made or removed, rows added from a file — it says that
first, and the statements and their bound values stand one click away, under **Show the
SQL**. A change it cannot say in words, such as a change to the model or to permissions,
shows its statements at once; so does a change that takes something away, though it is said
in words. Either way the statements run in one transaction under the caller's login, and
PostgreSQL's answer is shown; what runs is what was shown, and a statement that is refused
says which of them it was, and that nothing was written. Where the change knows what a
statement is of, it names it: a file of rows refused as a whole says which row of the file
was refused. A change of more than five statements shows the first five, and the rest under
a button that says how many there are.

**Help**, in the header, says what a click, a paste and a key do in a grid, and where a
change waits.

## Draw a column the site's own way

A column's metadata may name a renderer for each situation the column is drawn in:

```sql
INSERT INTO platform.item_metadata (scope, schema_name, table_name, column_name, key, value)
VALUES ('column', 'audiences', 'audiences', 'data_filter', 'renderers', '{"list": "rule"}');
```

The interface asks for a renderer by name and never needs to know what it is. The
site gives the interface its own renderers in the module its `platform.json` names:

```ts
import { registerRenderers } from '@platform/ui/renderers'

registerRenderers({
  rule: ({ value }) =>
    Object.entries(value as Record<string, unknown>)
      .map(([field, said]) => `${field} ${JSON.stringify(said)}`)
      .join(', '),
})
```

A renderer is given the value, the column that holds it, the row it is in, and what
the metadata says of the renderer itself. It draws the value and nothing else: the
list is drawn by it, in the grid and in the gallery, and a value in a row form that
the reader may not write is drawn by it as well. A value that is written keeps its
input, for a renderer draws and does not edit.

A name the site does not have is not an error: the value is drawn as the interface
has always drawn it. The interface never shows its own ignorance in the reader's
data, and what a column looks like is the site's own business.

## Write a column the site's own way

A renderer for a column that may be written is that column's input: the site draws
the value and writes it, through the writing the renderer is given. A site that
wants a field of its own shape names its renderer for the column, and the
interface draws the field with it.

A field of a _kind_ — a row a key points at, the rows a row is linked to, a JSON
document — is drawn by a widget, and a site may replace any of them by name. The
interface's own widgets are `relation`, `links` and `json`; a widget of the same
name replaces the interface's, wherever it is used:

```ts
import { registerWidgets, targetPicker } from '@platform/ui/site'

registerWidgets({
  links: targetPicker({
    // The columns shown beside the name of a row that is named like another.
    columns: (table) => (table.table === 'tenants' ? ['role'] : []),
  }),
})
```

The picker the interface draws of its own finds a row by its name. A picker a site
draws may browse the rows of the target, look in every column the reader may
search, and tell two rows apart that are named alike — the tenants of a contract
are told by the group they belong to. `single: true` picks one row rather than
many, for a field that points at a row. A site that wants a picker of another
shape writes a widget of its own and registers it by name; the rows it offers are
read with `useTargetRows`, which reads them as the reader may read them.

A widget the site does not have is not an error either: the field is drawn as the
interface has always drawn it.

## A type an extension brings

The interface knows PostgreSQL's own types. A type an extension brings — PostGIS's
`geometry`, say — is drawn as text until the site says what it is. The site says it
once, by the type's name, in the same module as its renderers:

```ts
import { registerTypes } from '@platform/ui/site'

registerTypes({
  geometry: { kind: 'json', read: 'jsonb', operators: ['is_null', 'not_null'] },
})
```

- `kind` is the interface's own kind its values are treated as: `json` draws them with
  the JSON editor, and a list neither searches nor groups by them.
- `read` is a type its values are read as, by a cast PostgreSQL has: a geometry read as
  `jsonb` is GeoJSON. A value is written as it is, and the type's own input reads it —
  PostGIS reads GeoJSON text — so a value that is not one is refused by PostgreSQL.
- `operators` are the conditions a filter offers on it. A filter of another kind's
  conditions would ask of the type's text, which is seldom what anyone means.

The name matches the type however the catalog writes it: `geometry(MultiPolygon,4326)`
and `public.geometry` are both a `geometry`; a list of them is not. A column of the
type may still name a renderer of the site's own, as any column may.

The development site runs PostgreSQL in the page, and an extension must be there too.
The module `platform.json` names as `pglite.extensions` gives PGlite its extensions, and
the site's SQL creates them as a server's would:

```ts
import { postgis } from '@electric-sql/pglite-postgis'

export const extensions = { postgis }
```

The module is part of the development site alone; the published site never carries it.

## Lists of the administration and answers to SQL

The lists under Admin and the rows a statement returns on the SQL page are drawn in the
same grid as table rows, under the same controls: search, filter groups, columns (shown,
hidden, pinned, resized, reordered), sort by the headings, group by a column whose values
repeat, and CSV export of the rows in view. Nothing in them is written in a cell, so a
click on a cell opens the row it is of, where the row has a page or a drawer. These rows
are already read, so the controls work on them in the browser rather than asking PostgreSQL
again. Each Admin list keeps its
column arrangement with the reader's [settings](#settings), so it is the same in the next
browser they sign in with; search, filter, sort, and grouping last for the visit. Saved layouts, gallery, and kanban stay with table rows.

## The diagram of a schema

A schema's diagram draws its tables as cards, with the keys between them as arrows. An
arrow leaves by the column that holds the key and arrives at the column it points at, so
the diagram says which column is the key and not only that there is one. A column that
holds a key is written in the accent of the page, and a column that a key points at is
tinted; the legend at the top of the diagram says what the marks mean. The tables of
another schema that a key reaches are drawn in a box of their own, so the boundary a key
crosses is visible; a card with many columns is folded to the columns that matter, and a
click opens it. A table under the pointer keeps the tables a key joins it to in sight and
the rest of the diagram out of the way. Double-clicking a table takes the reader to the
table's page. A schema too big for the page is panned over, with the map in the corner to
say where the reader is.

The cards are laid out by ELK, which is fetched when a diagram is first drawn. The diagram is
drawn on a board of its own: the cards are lifted from it, and the keys are drawn over it
with a ground under them, so that a key is read apart from what it runs over.

## Change the model or permissions

Model and access pages use shared tables and JSON Schema forms. Creating or changing a
column, grant, or policy opens the common review dialog, which shows the SQL and bound
values. PostgreSQL validates the submitted change.

## Run SQL

The CodeMirror editor provides PostgreSQL syntax and catalog-based completion. In a
published build, Run sends the script to PostgreSQL using the simple query protocol on
a dedicated connection inside a transaction. PostgreSQL splits the script and applies
its transaction rules. The page displays results and notices. Explain shows a query
plan. Explain and measure executes the statement and rolls back its transaction.

## The colour scheme

The interface has a light scheme and a dark one. The page follows the reader's system
until they choose, and the button in the header — beside the brand on the sign-in pages
— turns the page from one to the other. The choice is kept with the reader's
[settings](#settings), and in the browser as well, so that the sign-in pages are drawn in
it before anybody has signed in. The grid of rows, the diagram of a schema, and the SQL
editor are drawn in the same scheme as the page around them.

## Settings

The Settings page, under the reader's name, holds what they have chosen for themself. A
choice is in force as it is made and is written a moment after, without the review a
change to the site's data is given: it changes what its owner is shown and nothing anybody
else reads. The choices are rows of `platform.settings`, which PostgreSQL shows to the
login that wrote them and to nobody else ([privileges](access.md)), so they are the same
wherever the reader signs in. A write PostgreSQL refuses is told, and the choice stays for
the visit.

| Setting       | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Colour scheme | Light, dark, or the system's. The header's button writes the same setting. A choice made in a browser before the settings were kept is brought along the first time its maker signs in.                                                                                                                                                                                                                                                           |
| Time zone     | The zone of the reader's PostgreSQL sessions (`TimeZone`), from the server's own list. PostgreSQL writes every `timestamptz` in it, so the rows, a search of them, a CSV and the answers to SQL say a moment the same way, and a time written without a zone is read in it. Unset, it is the server's own.                                                                                                                                        |
| Start page    | Where `#/` leads: the first table the reader may read, the workflow, SQL, or a table of their choosing. A table they may no longer read falls back to the first they may.                                                                                                                                                                                                                                                                         |
| Saving        | How a change made in a grid is written. **Show me first**: the change is staged, and is said in words and as SQL before it runs when the reader says so. **Save as I go**: a change is written as it is made, as a spreadsheet writes, and a notification offers **Take back** and **Show the SQL**; Ctrl+Z takes the last change back. Removing rows is shown first either way. A write PostgreSQL refuses is told, and the change stays staged. |
| Lists         | How many of the administration's lists keep an arrangement of their columns, and a button that forgets them. Arrangements a browser kept before are brought along once.                                                                                                                                                                                                                                                                           |

A zone the server does not know is refused by PostgreSQL and the session keeps the
server's: a setting never stands between a reader and their rows. Nothing among the
settings grants or limits access.

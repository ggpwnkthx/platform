# Interface

The static interface runs under the reader's PostgreSQL login. The command palette
opens with Ctrl+K or Command+K and finds accessible data, model pages, roles, and tools.

## Pages

The router stores page addresses after `#`, so the static host can serve one document
for all pages.

| Address | Page |
| --- | --- |
| `#/data/campaigns/objectives` | Table data in a grid, gallery, or kanban. |
| `#/data/campaigns/objectives/<id>` | Row form, related rows, and row history. |
| `#/data/campaigns/objectives/new` | Form for a new row. |
| `#/admin` | Administration overview: who you are, the server, and counts of what it holds. |
| `#/admin/sessions` | Who is connected and what they run. |
| `#/admin/roles?role=<role>` | The roles, and one of them over the list: what it holds on each table, its members, its default grants. |
| `#/admin/schemas/campaigns` | Schema objects and grants. |
| `#/admin/schemas/campaigns?table=objectives&part=policies` | A table over its schema: columns, constraints, indexes, privileges, row security, and triggers. |
| `#/admin/schemas/campaigns/diagram` | Tables and foreign keys. |
| `#/admin/storage` | Table sizes, dead rows, VACUUM, ANALYZE, and REINDEX. |
| `#/admin/extensions` | Extensions offered and installed. |
| `#/sql` | PostgreSQL script editor and results. |

The header's modules are Tables, Views, SQL, and Admin. Tables and Views
share the `#/data/…` addresses; which module is current follows what the relation is.
The Tables pane lists a schema's tables with its link tables folded under "Link
tables"; the Views pane lists its views, plain and materialized.
The Admin pane groups the administration into the server (sessions, storage,
extensions), access (roles), and each schema's model. The addresses from before it —
`#/database`, `#/roles/<role>`, and `#/schemas/…` — lead to the same pages under it.

## Browse and edit rows

The list address carries search, filters, sort order, grouping, view, and column
preferences. Filters support groups with all or any conditions. The grid reads 100
rows at a time. It supports in-place edits, paste, fill, and column arrangement.
Edits are staged until the reader reviews and runs the SQL. The gallery shows cards.
The kanban groups them by a column and proposes an update when a card moves.

Saved layouts can be private or shared according to [database policies](access.md).
CSV export uses the current query and caps the result at 10,000 rows. CSV import
matches writable column names and previews one insert per row, up to 1,000 rows.

Row forms are generated from catalog metadata. A foreign key can offer a searchable
reference and a join table can offer a multi-select. A JSON column is drawn by a JSON
editor, and the document is kept as it is. Read-only fields remain visible
where the caller may read them. On a versioned row, edits use the version the reader
saw. Loading an earlier version fills the writable form fields. Saving it is an
ordinary reviewed update.

## Draw a column the site's own way

A column's metadata may name a renderer for each situation the column is drawn in:

```sql
INSERT INTO platform.item_metadata (scope, schema_name, table_name, column_name, key, value)
VALUES ('column', 'campaigns_audiences', 'audiences', 'data_filter', 'renderers', '{"list": "rule"}');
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

## Lists of the administration and answers to SQL

The lists under Admin and the rows a statement returns on the SQL page are drawn in the
same grid as table rows, under the same controls: search, filter groups, columns (shown,
hidden, pinned, resized, reordered), sort by the headings, group by a column whose values
repeat, and CSV export of the rows in view. These rows are already read, so the controls
work on them in the browser rather than asking PostgreSQL again. Each Admin list keeps its
column arrangement in this browser between visits; search, filter, sort, and grouping last
for the visit. Saved layouts, gallery, and kanban stay with table rows.

## Change the model or permissions

Model and access pages use shared tables and JSON Schema forms. Creating or changing a
column, grant, or policy opens a common review dialog. The dialog shows SQL and bound
values, runs the statements in one transaction under the caller's login, and shows
PostgreSQL's response. PostgreSQL validates the submitted change.

## Run SQL

The CodeMirror editor provides PostgreSQL syntax and catalog-based completion. In a
published build, Run sends the script to PostgreSQL using the simple query protocol on
a dedicated connection inside a transaction. PostgreSQL splits the script and applies
its transaction rules. The page displays results and notices. Explain shows a query
plan. Explain and measure executes the statement and rolls back its transaction.

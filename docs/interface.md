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
| `#/schemas/campaigns` | Schema objects and grants. |
| `#/schemas/campaigns/diagram` | Tables and foreign keys. |
| `#/schemas/campaigns/tables/objectives` | Columns, indexes, constraints, privileges, policies, and triggers. |
| `#/roles`, `#/roles/<role>` | Roles, memberships, default grants, and effective table privileges. |
| `#/versions/campaigns` | Recent visible row history across a schema. |
| `#/database` | Sessions, table sizes, and extensions. |
| `#/sql` | PostgreSQL script editor and results. |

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
reference and a join table can offer a multi-select. Read-only fields remain visible
where the caller may read them. On a versioned row, edits use the version the reader
saw. Loading an earlier version fills the writable form fields. Saving it is an
ordinary reviewed update. The Versions page can also propose an insert to restore a
deleted row when the reader has access to the history and may insert into the table.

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

# Privileges

PostgreSQL authorizes each statement using the caller's login and effective role
memberships. The interface uses catalog information to decide which controls to show.

## Reading and writing data

1. The caller needs database access and `USAGE` on the schema.
2. The caller needs the operation's table privilege or, where supported, the relevant
   column privileges. Reading columns in filters, sorts, or expressions also requires
   access to those columns.
3. Row policies decide which rows the caller can see or change when row security
   applies. Platform-created tables start with row security enabled and no policies.

Use NOLOGIN groups to grant access to related users. Keep ownership and `BYPASSRLS`
away from ordinary application roles. Table owners normally bypass row security unless
it is forced, and an owner still controls the table's policies and triggers.

## Tenants

A tenant is a group role, and a row in `platform.tenants` that names it. The role says who
is in the tenant; the row says where the tenant sits, for a tenant may have a parent, and
a reader of a parent reads its sub-tenants. What a tenant holds is a site's own: its rows
are in the site's schemas, and each of those tables says whose rows it holds in a policy
of its own, which asks the one question the platform answers.

```sql
CREATE POLICY tenant ON shop.orders
  USING (tenant_id IN (SELECT id FROM platform.reader_tenants()))
  WITH CHECK (tenant_id IN (SELECT id FROM platform.reader_tenants()));
```

- A tenant's group must exist, must be a group that cannot sign in, must not be one of the
  platform's own groups, and must not be tied to another tenant's group: a grant between
  two tenants' groups would carry one tenant's members into the other's rows, and the row's
  `parent_id` says who is under whom without that. A tenant's group belongs to that tenant
  alone, so a grant made between two tenants' groups afterwards carries nobody anywhere.
- The tree is a tree: a tenant is neither its own parent nor its own ancestor.
- A reader sees the tenants whose group they are a member of, and the sub-tenants of those;
  an operator sees them all. `platform.tenant_paths` gives each tenant under the ones above
  it, rooted where the reader's sight starts, and `platform.tenant_members` the memberships
  of each tenant's group that the reader may see.
- A tenant is made, changed and taken away by an operator alone. Who is in a tenant is a
  GRANT, which PostgreSQL keeps and the Roles page makes. A site's table points at
  `platform.tenants` with a foreign key: `platform_users` holds `REFERENCES` on it, which
  lets a table name it and is not a right on its rows.

## Managing access

- **Schema pages** show schema grants, grants on other objects such as routines and
  sequences, and the objects in that schema.
- **Table pages** show privileges, row-security settings, and policies. The grant
  editor can grant privileges on the whole table or selected columns where PostgreSQL
  supports column-level grants.
- **Role pages** show role attributes, membership, default privileges, and effective
  table privileges. A LOGIN role is a person and a NOLOGIN role is a group.
- **Metadata** follows the item's visibility and ownership through policies on
  `platform.item_metadata`. Renames made through the interface carry applicable
  metadata to the new names as part of the change. For a direct SQL rename, save
  and remove applicable metadata under the original names before renaming the
  objects. Insert it under the new names in the same transaction.
- **Settings** are each person's own. `platform.settings` holds them by the login that
  wrote them (`session_user`), and its one policy, forced on the owner of the table too,
  shows and lets write a row to that login alone: there is no sharing, and an operator
  reads no more of them than anybody. A superuser and a role with `BYPASSRLS` are held to
  no policy, here as everywhere. A setting changes what its owner is shown, and never what
  they may read or write.
- **Dashboards** are shared as a workflow layout is. `platform.dashboards` holds each one
  by its maker (`created_by`), and a reader is shown their own, and the ones shared with
  PUBLIC or with a role they are a member of where they may read every relation and column
  the definition names. Sharing with a role needs membership of it; sharing with PUBLIC and
  with one of the platform's own groups is an operator's. A dashboard that names a relation
  or a column a reader may not read is their maker's and an operator's alone until it is
  mended, as a layout that names a column they may not read is. A card of words is a widget
  that names no relation, and is read by all it is shared with; a link in it names a
  relation, and is read by those who may read that. A widget that names a column and no
  relation of its own is read by nobody, its maker and an operator excepted.

- **Pipelines and handlers** are read and written by policy, as the tables of the jobs are.
  A pipeline is seen by its maker (`created_by`), by those it is shared with, by an operator,
  and by whoever may run one of the handlers it names — who must read it to do the work it
  hands out; it is changed and deleted by its maker and an operator. A handler is run by the
  members of the role it names as its runner, by its maker and by an operator, and is changed
  and deleted by its maker and an operator. A run is started by those who may see the
  pipeline; a job is claimed, renewed and finished by whoever may run its handler. Sharing a
  pipeline, or naming a runner, needs membership of the role named; PUBLIC and the platform's
  own groups are an operator's to name.

Grant delegation follows PostgreSQL's `WITH GRANT OPTION` and group delegation follows
`WITH ADMIN OPTION`. The structured change dialog previews each statement, runs the
change in a transaction, and shows PostgreSQL errors with their SQLSTATE. If PostgreSQL
warns that a GRANT or REVOKE made no change, the dialog rolls back the transaction.

New interface-created LOGIN roles receive membership in `platform_users`. That
membership gives access to the database and Platform helpers. Application schema
privileges and row policies are assigned separately. To revoke network sign-in and end
active sessions, see [operations](operations.md#revoking-sign-in).

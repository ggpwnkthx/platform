# Applying site SQL

A site is a directory with a `platform.json` and a `vite.config.ts`. The `sql`
array lists the site's SQL files in order. The development build applies the Platform
installer and these files to PGlite, once, and writes the database as a file the page
loads; a page that finds no such file applies them itself. On a server, the operator
applies the files explicitly with `psql`. Building the production site leaves the
database untouched.

```json
{
  "sql": ["sql/roles.sql", "sql/core.sql", "sql/views.sql", "sql/demo.sql"]
}
```

See [Campaigns](../examples/campaigns) for a working site directory. Its Vite config
imports `site` from `@platform/ui/vite` and exports `site(import.meta.dirname)`. The
site plugin also recognizes an optional `extensions` path and imports that module for
side effects in both modes. A site's extensions module may give the interface the
site's own [renderers](interface.md#draw-a-column-the-sites-own-way) and
[widgets](interface.md#write-a-column-the-sites-own-way), by name, with
`registerRenderers` from `@platform/ui/renderers` and `registerWidgets` from
`@platform/ui/site`, and say what the [types an extension brings](interface.md#a-type-an-extension-brings)
are with `registerTypes`. An optional `pglite` object holds what PostgreSQL in the page
is given and a server never is: its `extensions` path names a module whose `extensions`
PGlite loads, so that the site's SQL may create them, and its `sql` array lists SQL that
PGlite applies after `sql`, such as example people: on a server, people are the roles its
administrator makes.

```json
{
  "pglite": { "extensions": "dev/pglite.ts", "sql": ["dev/people.sql"] }
}
```

## Apply the Campaigns example to a server

This is a reference procedure. The example SQL is exercised in PGlite by the test
suite. Live PostgreSQL and issuer setup are covered separately in
[operations](operations.md).

1. Install Platform in a dedicated empty database using the
   [installation procedure](operations.md#install-the-database). The example's places
   are PostGIS geometry: the server must have PostGIS available, as the
   [PostgreSQL image](../deploy/images/postgres/Dockerfile) does, and the places file
   creates it.
2. As a cluster administrator, point `psql` at that database from the repository root.
   This command creates the groups and the administrator, and installs the example
   schema and sample data. The example people of `dev/people.sql` are for PGlite alone.

   ```bash
   PGOPTIONS='-c deployment.admin=admin@example.com' \
     psql -d platform -1 -v ON_ERROR_STOP=1 \
       -f examples/campaigns/sql/roles.sql \
       -f examples/campaigns/sql/campaigns.sql \
       -f examples/campaigns/sql/audiences.sql \
       -f examples/campaigns/sql/places.sql \
       -f examples/campaigns/sql/measurement.sql \
       -f examples/campaigns/sql/views.sql \
       -f examples/campaigns/sql/demo.sql
   ```

   Replace the example administrator with the identity for the test deployment.
   The files run in one transaction and a failure rolls them back. To discard a
   successful example installation, retire the disposable database and review its
   cluster-wide example roles before removing them.

3. Verify the installation and sample table as the administrator.

   ```bash
   psql -d platform -c 'SELECT version FROM platform.installation;' \
                    -c 'SELECT count(*) FROM campaigns.objectives;'
   ```

## Write an application schema

Create schemas and tables under the roles that should own them. Use
`platform.create_table(schema_name, table_name)` for a table with the standard UUID
key, version counter, stamps, and row security. Define column types, constraints,
foreign keys, grants, and policies in ordinary SQL. Use `platform.keep_versions` to
attach history to a compatible existing table. That function installs the history
triggers. Review role ownership and access separately.

A site may hold more than one schema, and the split may follow ownership: each schema
has an owner group of its own, and the owner may change its own tables and not the
others'. Keys and row policies may cross the boundary — a policy in one schema may read
the tables of another, and the reader's own rights decide what it sees — so the schemas
that hold what is shared come first, and the views, which may read across several,
come after them.

Site SQL is written to initialize a database. Changes to an existing site need
explicit SQL that applies to its current schema. Use `INSERT` for imports that run
under row policies. PostgreSQL accepts `COPY FROM` or `\copy` for a role with write
access only when row security does not apply to that role. Imports through the
standard insert trigger receive new stamps. Historical row versions begin when
those rows are subsequently changed.

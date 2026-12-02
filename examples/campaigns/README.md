# Campaigns example

Campaigns models an advertising operation in PostgreSQL. It includes tenants,
advertisers, contracts, objectives, audiences, geoframes, markets, and matchbacks.
The database holds the site's access rules and constraints, so they apply to all
clients.

## The schemas

The operation is four schemas, and each has an owner group of its own, so that each
may be administered on its own. The split is by ownership, not by vocabulary: the
core holds what the whole operation shares, and the others hold what a team owns.

| Schema | Owner | Holds |
| --- | --- | --- |
| `campaigns` | `campaigns_admins` | The tenants, the advertisers, the contracts and the objectives: the hub everything else hangs off. |
| `campaigns_audiences` | `campaigns_audiences_admins` | The audiences, their types, their sources, and their tags. |
| `campaigns_places` | `campaigns_places_admins` | The places, and the markets that hold them. |
| `campaigns_measurement` | `campaigns_measurement_admins` | The address lists and the matchbacks: what a campaign sold. |

The boundaries are real: a key may cross them, and a row policy in one schema may read
the tables of another, but each schema's owner may change its own tables and not the
others'. The core is shared: the audiences schema points at the core's advertisers and
objectives, the places schema at the core's advertisers, and the measurement schema at
the core's objectives and the audiences schema's audiences.

There is no CRM schema, because the model has no CRM tables: the clients are the
advertisers, their people are the contracts' contacts, and their places are in the
places schema.

## Run the example

Follow the [repository quick start](../../README.md#try-the-example). With
`bun run dev:ui`, the browser loads the SQL files in the order listed in
[`platform.json`](platform.json): the roles, then each schema, then the views, then
the demonstration rows, and then the example people of
[`dev/people.sql`](dev/people.sql) and the contracts' contacts that name them. Vite
prints the URL. Choose a demo identity after opening it.

| Role | Demonstrates |
| --- | --- |
| `admin@example.com` | Administrative membership and model ownership through the four schemas' owner groups. |
| `alice@example.com` | Planner access for Northwind and its child tenant, Northwind West. |
| `bob@example.com` | Planner access for Contoso, separate from Northwind. |
| `carol@example.com` | Viewer access for Northwind West, with commercial terms omitted by column privileges. |

These people exist only in the page. `bun run dev` installs the same SQL on a real
server without them: its one person is the administrator you name, who signs in
through the platform's issuer and makes everyone else on the Roles page.

## The interface's look

[`theme/theme.ts`](theme/theme.ts), named by `theme` in `platform.json`, gives the
interface Campaigns' name, its mark (in ESQ orange) as logo and icon, and the ESQ design
tokens in Mantine's terms: ESQ orange as the accent, ESQ red, green and blue in place of
Mantine's, neutral grey, Roboto and Figtree served beside the site, and the tokens'
radius. The module's comment says how each token was carried over. The sign-in pages
are drawn in the same theme: the build writes the issuer's from it. See
[a site's own look](../../packages/ui/README.md#a-sites-own-look).

## The sign-in pages

The pages the platform's issuer ([`packages/auth`](../../packages/auth)) draws when
someone signs in, in `bun run dev` and in the Compose stack, are Campaigns' own, in the
interface's look, name and mark (above). The `auth` entry of
[`platform.json`](platform.json) names their words, and [`auth/`](auth) holds them, laid
out as the package's own [`web/`](../../packages/auth/web) folder: each file there replaces
the package's file at the same path, and every file left out stays the package's. The
example uses every kind of change the issuer allows beside the look:

| Change | Where | In Campaigns |
| --- | --- | --- |
| Values for the templates | `auth.extra`, read in a template as `{{ extra "key" }}` | The tagline, the note under the form, the footer's notice and help link. |
| A page | any of `auth/templates/` | The choice of how to sign in (`login.html`), the password form (`password.html`), the error page (`error.html`), and psql's device sign-in (`device.html`, `device_success.html`), each reworded. |
| The package's static files | `auth/static/` | `static/img/oidc-icon.svg`, the icon of the button of an OIDC connector, such as a company's own sign-in. |
| Anything else in `web/` | `auth/robots.txt` | Search engines are asked to stay away. |

The templates are written in Go's template syntax, as Dex's were, and can call the
functions `issuer`, `logo`, `url .ReqPath "<path>"` and `extra "<key>"`, and Sprig's, such
as `default` and `upper` ([the full list](../../packages/auth/README.md#the-pages)). Each
template says what the issuer gives it at the top. Both stacks add two values to `extra`: `site`, the site's own
address, and, in the Compose stack, `admin`, the address the password form opens with. A
site's own `password.html` should keep that, as Campaigns' does.

The issuer reads its pages when it starts: restart `bun run dev`, or rebuild the Compose
stack's `auth` image, to see a change. The templates replace the package's whole, so when [`packages/auth/web`](../../packages/auth/web) changes, compare
them with it. A template that calls a function the issuer lacks stops it at start, and
`bun test packages/auth` draws every Campaigns page.

A reader sees a tenant when they are a member of that tenant's group, or of a group
above it: Northwind sees Northwind West, and Northwind West does not see Northwind. The
tenant that holds a row is the only thing that grants it.

One exception, and it is short: a row no tenant holds yet is seen by the person who wrote
it, so that they may give it to their own tenant in the same transaction. Once a tenant
holds it, that tenant is the only way in, and the writer sees it by that tenant's hand or
not at all. A link names two rows, and both must be visible: reading a link may not
disclose an identifier the reader may not see.

## Saying who is in a tenant

Two PostgreSQL groups answer two different questions, and both are ordinary roles:

| Group | Question |
| --- | --- |
| `tenant_northwind`, `tenant_contoso`, `tenant_northwind_west` | Whose rows may this person see? |
| `campaigns_planners`, `campaigns_viewers` | What may this person do with them? |

Putting a person in a tenant is a `GRANT`: `GRANT tenant_northwind TO "dana@example.com"`.
The administrators hold each of these groups with the right to admit others, so the Roles
page (Admin, Roles, the group, Members) can add and remove people, and so
`campaigns.give_access('Northwind', 'dana@example.com')` can do both at once — the
tenant and the rights, in one call, from the SQL page. `campaigns.tenant_members` says
who is in which tenant, in the example's words.

The rights are the person's, not the tenant's: someone who plans for one tenant plans
for every tenant they are in. Only the rows are a tenant's.

## The demonstration rows

The rows are the real ones. The advertisers, their markets, the places those
markets hold and the competitors they watch beside them, and the shapes of those
places are taken from the Keystone project this example is modelled on — the
advertisers with the accounts they are bought on, the places with their addresses
and their boundaries, and the two places a data provider has an issue with. The
contracts, the objectives and their terms, the audiences and the matchbacks are
written for the demo, but they hang on those rows: every objective belongs to an
advertiser that really runs the places its audiences are built from.

So the demo shows what the rules do on rows that look like the ones an agency
would have: eight advertisers across three tenants, ten markets, sixty-six places,
nine objectives with two of them still waiting for a CPM, and four of them changed
after they were made, keeping the terms they ended.

Two of the external IDs show the two forms a place can have: an ESQID
(`EF~34273`, `01~00027`) and a Placekey (`222-222@5r6-t8m-73q`).

## Rules in the database

- A NOLOGIN group represents each tenant. `campaigns.reader_tenants()` says which
  tenants a reader may see: the ones whose group they are in, and the sub-tenants of
  those, which the tenants table's own `parent_id` names. Every row policy asks that one
  function, and related rows inherit visibility through their foreign keys.
- A tenant's role must be a group of its own. It cannot be one of the deployment's shared
  groups, or every member of that group would hold the tenant.
- Tenancy is granted, not assumed. A contract is seen by the tenants that hold it, and a
  planner may give a contract to a tenant they are in only while no tenant they cannot see
  holds it already. Any other tenancy is the administrator's to give.
- A deferred constraint trigger requires every contract to have at least one tenant at
  commit, and every matchback at least one objective, so that no row sits outside the
  tenancy altogether.
- An objective's pricing trigger derives budget or impressions from its commercial
  terms. Updates retain the prior terms in row history, subject to current access.
- Audience tags use an ordered join table. Market titles are unique per advertiser.
  Other rules use checks, generated columns, and triggers.

The SQL is in [`sql/`](sql): [roles](sql/roles.sql),
[core](sql/campaigns.sql), [audiences](sql/audiences.sql),
[places](sql/places.sql), [measurement](sql/measurement.sql),
[views](sql/views.sql), and the [rows](sql/demo.sql). See
[applying SQL](../../docs/sql.md) for a server install and
[static hosting](../../deploy/cdn/README.md) for building the browser site.

## The site's own drawing of a column

An audience is built from rules, and the rules are held as JSON documents. The
site draws them in its own words — `visit_count is at least 2` — through a renderer
of its own, in [`extensions/extensions.tsx`](extensions/extensions.tsx):

```ts
registerRenderers({
  /** An audience's rule, as the audience team reads it: "visit_count is at least 2". */
  rule: ({ value }) =>
    Object.entries(value as Record<string, unknown>)
      .map(([field, said]) => `${field} ${how(said)}`)
      .join(', '),
})
```

The audience's metadata names that renderer for the list, and the interface asks
for it by name. A name the site does not have is not an error: the document is
drawn as the interface has always drawn it.

The site draws its own many-to-many picker as well — the tenants of a contract are
told by the group they belong to, and a row is found by any column the reader may
search:

```ts
registerWidgets({
  links: targetPicker({
    columns: (table) => (table.table === 'tenants' ? ['role'] : []),
  }),
})
```

See [drawing a column the site's own way](../../docs/interface.md#draw-a-column-the-sites-own-way)
and [writing a column the site's own way](../../docs/interface.md#write-a-column-the-sites-own-way).

## Places drawn with PostGIS

A place's boundary is a PostGIS `geometry(MultiPolygon, 4326)`, created by
[`sql/places.sql`](sql/places.sql). PostgreSQL holds it to a valid shape and works
out the acres it covers on the ground, as a generated column. A data provider sends a
place as a GeoJSON FeatureCollection, and `campaigns_places.boundary_of` makes one
boundary of it: the demonstration rows are loaded through it.

The interface does not know PostGIS. The site says what a geometry is, once, in
[`extensions/extensions.tsx`](extensions/extensions.tsx): it is read as GeoJSON, edited as JSON, and a filter
asks only whether there is one. PostGIS reads the GeoJSON written back, and refuses
what is not a boundary.

```ts
registerTypes({
  geometry: { kind: 'json', read: 'jsonb', operators: ['is_null', 'not_null'] },
})
```

The boundary's metadata names the site's [`shape`](extensions/shape.tsx) renderer: a thumbnail
in a list, and in a row a drawing with its GeoJSON beneath, written where the reader may
write it. It is drawn as it lies, with no map beneath it, so the page loads nothing
from anywhere else.

The development site runs PostGIS in the page as well: [`dev/pglite.ts`](dev/pglite.ts) gives
PGlite the extension, and the places file creates it as it would on a server. It is a
large download, made once; the published site never carries it. See
[a type an extension brings](../../docs/interface.md#a-type-an-extension-brings).

## The tests

The tests that read these rows live here, in [`test/`](test): the example's own rules and
tenancy, the rows and links its tables hold, the model and access over its schema, and
the interface's forms over its objectives and markets. They install the migration and
this example's SQL in an in-memory PostgreSQL and act as the example's roles.

```bash
bun test examples/campaigns
```

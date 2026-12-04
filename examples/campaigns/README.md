# Campaigns example

Campaigns models an advertising operation in PostgreSQL. It includes tenants,
advertisers, contracts, objectives, audiences, geoframes, markets, and matchbacks.
The database holds the site's access rules and constraints, so they apply to all
clients.

## The schemas

The operation is four schemas, and each has an owner group of its own, so that each
may be administered on its own. The split is by ownership, not by vocabulary: the
core holds what the whole operation shares, and the others hold what a team owns.

| Schema                  | Owner                          | Holds                                                                                              |
| ----------------------- | ------------------------------ | -------------------------------------------------------------------------------------------------- |
| `campaigns`             | `campaigns_admins`             | The tenants, the advertisers, the contracts and the objectives: the hub everything else hangs off. |
| `campaigns_audiences`   | `campaigns_audiences_admins`   | The audiences, their types, their sources, and their tags.                                         |
| `campaigns_places`      | `campaigns_places_admins`      | The places, and the markets that hold them.                                                        |
| `campaigns_measurement` | `campaigns_measurement_admins` | The address lists and the matchbacks: what a campaign sold.                                        |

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

| Role                | Demonstrates                                                                          |
| ------------------- | ------------------------------------------------------------------------------------- |
| `admin@example.com` | Administrative membership and model ownership through the four schemas' owner groups. |
| `alice@example.com` | Planner access for Northwind and its child tenant, Northwind West.                    |
| `bob@example.com`   | Planner access for Contoso, separate from Northwind.                                  |
| `carol@example.com` | Viewer access for Northwind West, with commercial terms omitted by column privileges. |

These people exist only in the page. `bun run dev` installs the same SQL on a real
server without them: its one person is the administrator you name, who signs in
through the platform's issuer and makes everyone else on the Roles page.

## The interface's look

[`theme/index.ts`](theme/index.ts), named by `theme` in `platform.json`, gives the
interface Campaigns' name, its mark (in ESQ orange) as logo and icon, and the ESQ design
tokens in Mantine's terms: ESQ orange as the accent, ESQ red, green and blue in place of
Mantine's, neutral grey, Roboto and Figtree served beside the site, and the tokens'
radius. The module's comment says how each token was carried over. The sign-in pages
are drawn in the same theme. See
[a site's own look](../../packages/ui/README.md#a-sites-own-look).

## The sign-in pages

The pages the platform's issuer ([`packages/auth`](../../packages/auth)) shows when
someone signs in, in `bun run dev` and in the Compose stack, are the interface's
([`@platform/ui`](../../packages/ui/README.md#the-sign-in-pages)), built with the site into
`.dist/sign-in`: Campaigns' name, mark and colours (above), and its words.
[`sign-in.tsx`](sign-in.tsx), named by `signIn` in
[`platform.json`](platform.json), gives the tagline under the heading, the note under the
sign-in, and the footer's notice and help link.

Both stacks give the pages two values: `site`, the site's own address, which the name and
mark link to, and, in the Compose stack, `admin`, the address the password form opens with.
The issuer reads its pages when it starts: restart `bun run dev`, or rebuild the Compose
stack's `auth` image, to see a change. `bun test examples/campaigns` builds them and has the
issuer serve them.

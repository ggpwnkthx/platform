# @platform/ui

The interface: a static site whose pages speak PostgreSQL's protocol themselves, as
the person signed in. It is built on Mantine, TanStack Router and Query, and React
JSON Schema Form, with SQL queries and statements from [`@platform/core`](../core).

## Build a site

A site is a folder with a `platform.json` and a two-line `vite.config.ts`:

```ts
import { site } from '@platform/ui/vite'
export default site(import.meta.dirname)
```

`platform.json` lists the SQL files the development site applies after the platform
installer (`sql`) and, optionally, a module of site extensions (`extensions`), a module
of the site's own look (`theme`, below), a module of the words on its sign-in pages
(`signIn`, [below](#the-sign-in-pages)), and what PostgreSQL in the page is given and a
server is not (`pglite`): a module that gives PGlite the PostgreSQL extensions the site's
SQL creates (`extensions`) and SQL applied after the site's (`sql`), such as example
people. See [the Campaigns example](../../examples/campaigns).

The development build applies the installer and that SQL once, under Node, and writes
the database as a file beside the page, which loads it in place of applying them again.
The file is named for the SQL it was made from, so a page never loads one that is not of
its own; a page that finds none applies the SQL itself.

| Command, in the site's folder   | Result                                                                                                                           |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `vite`                          | Development site: PostgreSQL runs in the page (PGlite) with demo identities.                                                     |
| `vite build`                    | Published site in `.dist`, with `config.json` and a `_headers` file for the CDN, and the issuer's sign-in pages in `.dist-auth`. |
| `vite build --mode development` | The development site as static files.                                                                                            |

The published build reads `PLATFORM_ISSUER`, `PLATFORM_CLIENT_ID`, `PLATFORM_CLAIM`,
`PLATFORM_RELAY_URL`, `PLATFORM_DATABASE_NAME` and `PLATFORM_STATEMENT_TIMEOUT_MS`
into `config.json` (`@platform/core/config`). `PLATFORM_BASE` is the path the site is
served under when it is not at the root of its origin (`/platform/campaigns/` for a
project's GitHub Pages); the pages and `config.json` are then under it, and the page
reads `config.json` at that base.

A site of its own may use the same answer: `@platform/core/config` holds it, with
`runtimeConfigFrom` (the environment read into the answer), `loadConfig` (the page reading
it) and `headersFile` (the headers a CDN is to serve the site with). The
[SQL terminal example](../../examples/sql-terminal) is such a site: it is built by its own
Vite configuration, and it reads the same `config.json`.

## Layout

| Path           | Responsibility                                                                                                                                                                                                                                      |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/app/`     | Shell, sign-in screen, the SQL page, and the routes that name every page. `read.ts` (every read, through TanStack Query), `names.ts` (what things are called) and `palette.ts` (the command palette) are here too, and are used across the others.  |
| `src/sign-in/` | The issuer's sign-in pages, built from `sign-in.html` apart from the interface.                                                                                                                                                                     |
| `src/session/` | The sign-in the interface keeps, and the `InPage` contract the dev mode fills. The sign-in itself is the issuer's client (`@platform/auth/client`), and the session is the relay's (`@platform/relay/client`).                                      |
| `src/data/`    | Row grid, cards, row forms, staged edits and what is written at once, CSV import, and the renderers a site gives the interface.                                                                                                                     |
| `src/kinds/`   | Columns, policies, grants, roles and other objects described as data.                                                                                                                                                                               |
| `src/change/`  | The dialog that shows a change's SQL and values, and runs it.                                                                                                                                                                                       |
| `src/form/`    | Schema-driven forms. Validation is left to PostgreSQL.                                                                                                                                                                                              |
| `src/ui/`      | The few components drawn by hand, and `ThemeProvider`; `src/theme.ts` and `src/theme.css` hold the look. `Records` and `RecordGrid` draw rows already read, beside `src/data/Grid.tsx`, which draws a table's: a list is drawn by both directories. |
| `dev/`         | The development site's in-page PostgreSQL and its choice of people. `vite.ts` brings it in for `--mode development` alone, and nothing in `src/` may import it (`biome.json`), so a published build never carries it.                               |

A page is kept where its subject is: `data/ListPage.tsx` and `data/RowPage.tsx` for rows,
`admin/` for the administration, `kinds/KindTable.tsx` for a kind, `app/SqlPage.tsx` for
SQL. `src/app/router.tsx` is the map of them all.

Two lint rules in `rules/` keep pages consistent: outside `src/ui`, no intrinsic
elements and no `className`, `style` or similar props. Two tests in `test/interface.test.ts`
keep the rest: outside `src/ui` nothing paints a ground of one scheme (`bg="yellow.0"`),
and nothing imports Mantine's `Loader`, `Modal` or `Drawer`. So the states a read can be in
(`Loading`, `Empty`, `Refusal` in `src/ui/Page.tsx`) and the dialogs (`Sheet`, `Dialog` and
`DialogActions` in `src/ui/Overlay.tsx`, with `src/ui/layers.ts` for what Escape closes)
look and close alike wherever they are drawn. A third test holds the same line for what a
page would otherwise say again: the size and colour of a button, the variant of a badge, the
size of an input. [`DESIGN.md`](DESIGN.md) says what each of them decides.

## A site's own look

The interface is drawn in `ThemeProvider` (`src/ui/ThemeProvider.tsx`): Mantine in the
platform's theme, with the site's laid over it, and the site's name, logo and icon in
the header, on the sign-in and in the window's title. A site gives its look in the
module its `platform.json` names (`theme`), whose default export is `defineTheme`:

```ts
import { defineTheme } from '@platform/ui/theme'
import logo from './logo.svg'

export default defineTheme({
  name: 'Acme',
  logo,
  favicon: logo,
  mantine: {
    colors: { acme: ['#e6f6ff', /* … ten shades … */ '#003a5c'] },
    primaryColor: 'acme',
    fontFamily: 'Source Sans 3, system-ui, sans-serif',
  },
})
```

`mantine` is a Mantine theme override (`createTheme`'s input): colours, the primary colour
and its shade, fonts, radius, spacing, and components' default props. What the site
leaves out stays the platform's. A font of the site's own, or CSS the theme's variables
do not reach, is imported by the theme module itself.

The site's policy says `style-src 'self'`, so MantineProvider cannot write the theme's
CSS variables into a `<style>`. The build reads the theme module (with Vite's module
runner) and writes them into a stylesheet instead (`virtual:platform-theme.css`, from
`themeCss` in `src/theme.ts`); the components get the same theme at run time, so the two
cannot disagree. The module is therefore read outside a page too: it may import
`@platform/ui/theme`, Mantine and assets, but nothing that needs a browser. A primary
colour that is not one of the theme's colours fails the build. In the dev server, a
change to the module reloads the page in its new look.

The sign-in pages share the look: they are drawn in the same provider and theme
([below](#the-sign-in-pages)).

The provider and the brand are also in `@platform/ui/site` (`ThemeProvider`, `useBrand`,
`BrandMark`) for a site's own components.

## The colour scheme

The interface has two schemes, light and dark. Until the reader chooses one, the page
follows their system; the choice is kept with the reader's settings in the database, and in
the browser's own storage as well (under Mantine's key, for the pages drawn before a
sign-in), and the button in the header — and beside the brand on the sign-in
pages — turns the page from one to the other. A site's own components may use the same
button (`ColorSchemeToggle`) or ask the page for the scheme (`useColorScheme`); both are
in `@platform/ui/site`.

The two schemes are one stylesheet: the light variables are the ground, and the dark ones
are laid over them when the page says so (`data-mantine-color-scheme`, which Mantine sets
from the reader's choice or their system). `color-scheme` says which ground it is, so
that the browser's own parts follow. The stylesheet also asks the reader's system when
the page has not said otherwise, and `public/color-scheme.js` says it before the page's
own scripts run: the reader must not see a flash of the wrong ground.

The colours that differ between the schemes are the platform's tokens (`--platform-*`,
written in `src/theme.ts`): a rule in `src/theme.css` names a token and not a colour of
Mantine's palette, for a colour of the palette is of one scheme and a token is of both.
A site's own colours are the same in both schemes; only the ground and the words on it
change.

The tokens hold the measures as well — the height of the header and the width of the pane,
and the corners, the lift and the type of what is drawn by hand — and they are of neither
scheme, so they are written once. Each is the theme's own scale where the scale has that
value (`--platform-radius-card` is `--mantine-radius-md`), so a site's radius, type and
spacing reach the frame, the pane and the diagram as they reach Mantine's components. A
rule in `src/theme.css` therefore holds no corner, shadow or size of type of its own: the
lengths it still holds are the diagram's geometry, which `src/ui/diagram/model.ts` and
`layout.ts` measure and the drawing has to agree with.

## The sign-in pages

The issuer's ([`packages/auth`](../auth/README.md#the-pages)) pages are this package's too:
`src/sign-in/` draws each page the issuer can show (the choice of how to sign in, the
password form, a terminal's device code, the device signed in, an error) with Mantine's
components in `ThemeProvider`, so they have the interface's colours, type, name, logo and
icon. A published build (`vite build`) builds them after the site, from `sign-in.html`, into
`<site>/.dist/sign-in` (`buildSignIn` in vite.ts), with relative addresses, so that the site
serves them at `/sign-in/` as a document of their own: nothing of the interface's is on that
page but what it draws with.

The issuer says which page is to be shown and what is on it, and the page asks it for the
state: the handle of the interaction is in the address's fragment, and the state is asked
of the issuer and answered to it — by the issuer's own client
([`@platform/auth/client`](../auth/README.md#the-client)), which the interface uses as every
other site does.
The fields' names, and the ids `login`, `password`, `user_code` and `submit-login`, are a
contract the end-to-end suite signs in by.

A site gives its words in the module its `platform.json` names (`signIn`), whose default
export is `defineSignIn`; each is text or components, and what is left out is not shown:

```tsx
import { Anchor } from '@mantine/core'
import { defineSignIn } from '@platform/ui/sign-in'

export default defineSignIn({
  tagline: 'Plan, buy and measure campaigns.', // under the heading
  note: 'An administrator adds people on the Roles page.', // under the sign-in
  footer: <Anchor href="mailto:help@example.com">Ask for help</Anchor>, // every page
})
```

## A site's own renderers and widgets

A column's metadata may name a renderer for each situation the column is drawn in.
The site gives the interface its renderers in the module its `platform.json` names
(`extensions`), and the interface asks for one by name:

```ts
import { registerRenderers } from '@platform/ui/renderers'

registerRenderers({
  /** An audience's rule, as the audience team reads it: "visit_count is at least 2". */
  rule: ({ value }) =>
    Object.entries(value as Record<string, unknown>)
      .map(([field, said]) => `${field} ${how(said)}`)
      .join(', '),
})
```

The list is drawn by the renderer — in the grid and in the gallery — and a value in
a row form that the reader may not write is drawn by it as well. A renderer for a
column that may be written is that column's input: it is given the writing, and
writes through it. A name the site does not have is not an error: the value is
drawn as the interface has always drawn it.

A field of a kind — a row a key points at, the rows a row is linked to, a JSON
document — is drawn by a widget, and a site may replace any of them by name. The
interface's own widgets are `relation`, `links` and `json`:

```ts
import { registerWidgets, targetPicker } from '@platform/ui/site'

registerWidgets({
  links: targetPicker({
    columns: (table) => (table.table === 'tenants' ? ['role'] : []),
  }),
})
```

`targetPicker` draws a picker of the rows of a target that browses them, looks in
every column the reader may search, and tells two rows apart that are named alike.
A site that wants a picker of another shape writes a widget of its own and reads
the rows with `useTargetRows`.

A type an extension brings — PostGIS's `geometry` — is said once by its name, with
`registerTypes` from `@platform/ui/site`: the interface's kind its values are treated
as, a type they are read as by a cast PostgreSQL has, and the conditions a filter
offers on it. See [a type an extension brings](../../docs/interface.md#a-type-an-extension-brings).

## A site's own layer

A site may give the interface a component of its own to draw over its pages, with
`registerOverlays` from `@platform/ui/site`:

```tsx
import { registerOverlays } from '@platform/ui/site'
import { Coach } from './Coach.tsx'

registerOverlays([Coach])
```

The component is drawn inside the interface's own providers — the theme, the router, the
reads and the sign-in — and beside the page, so that it is over the sign-in screen and
over every page alike, in the site's colours. It is given nothing else: no session, no
reads, no state of the pages. A site that teaches the interface, or that watches what is
done in it, finds what it points at in the page as a person would, and learns what was done
from the page and the address. See [the tutorial example](../../examples/tutorial), which
is such a site: a guided tour of the interface over a small library of its own.

A site that registers no overlay adds nothing to the page.

## Tests

```bash
bun test packages/ui
```

The tests that read the Campaigns data live with the example, in
`examples/campaigns/test`, and reach into this package through `@platform/ui/testing`:
the forms it draws from a table's columns, and the statements it writes.

Browser workflows are in the repository's `e2e/` suite (`bun run test:e2e`).

The look is drawn and compared by `bun run look` (`e2e/look`): the pages of the development
site in both schemes, against the images kept beside the spec. It fails on a difference, so
a change in the look that no test names is seen; `bun run look:update` keeps a change that
is meant. What the look is made of, and what may be decided where, is in
[`DESIGN.md`](DESIGN.md).

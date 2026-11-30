# Interface

The interface is a static site over the reader's own PostgreSQL login. It has no server. It
is built from packages, and the few rules below keep every page alike.

## Consistent by construction

1. **One component library.** Every page is Mantine components and their props, in one theme
   (`theme.ts`, with its variables as a file, `theme.css`). Outside `src/ui`, a lint rule
   refuses a raw element (`<div>`) and another refuses `className`, `style`, `styles` and
   `classNames`. A test refuses the rules being silenced.
2. **One form.** Every form is React JSON Schema Form with its Mantine theme
   (`form/Form.tsx`): a row's form is drawn from its table's columns, and every other form from
   a kind's JSON Schema. It has no validator: PostgreSQL holds the rules and says which was
   broken.
3. **Two lists.** Rows are react-data-grid (`data/Grid.tsx`); everything else PostgreSQL holds
   is one `KindTable` (mantine-datatable).
4. **One write path.** Every write is a `Change` (`change/change.ts`): its statements, with
   their values, are shown in one dialog before the button that runs them, they run as the
   reader in one transaction, and PostgreSQL's answer is shown with its SQLSTATE. A GRANT or
   REVOKE that changes nothing is a refusal; a write of one row that changes none is one too.

## Pages and addresses

The address is a hash, so one document serves every page with no rewrite rule on the CDN.

| Address                              | Page                                                                                              |
| ------------------------------------ | ------------------------------------------------------------------------------------------------- |
| `#/data/campaigns/objectives`        | The rows: a grid, a gallery or stacks, arranged as the address says                               |
| `#/data/campaigns/objectives/<id>`   | One row: its form, what stands on it, its versions                                                |
| `#/data/campaigns/objectives/new`    | A new row, and the INSERT that would write it with its links                                      |
| `#/schemas/campaigns`                | The schema: tables, types, views, routines, sequences, triggers, grants                           |
| `#/schemas/campaigns/diagram`        | The schema's tables and the keys between them                                                     |
| `#/schemas/campaigns/tables/markets` | The table's model: columns, constraints, indexes, privileges, row security and policies, triggers |
| `#/roles`, `#/roles/<role>`          | Roles; what one holds on every table, its members, its default grants                             |
| `#/versions/campaigns`               | The versions writes ended in the schema, and the rows removed from it                             |
| `#/database`                         | Sessions, tables by size, extensions                                                              |
| `#/sql`                              | A script, as the reader                                                                           |

The frame is a header (the modules, the command palette, who is signed in), a pane, and the
page. `Ctrl K` opens the command palette (Mantine Spotlight): every table, every table's
model, every schema and its diagram, every role, every page.

### The address of a list

| What                             | In the address                                                                                      |
| -------------------------------- | --------------------------------------------------------------------------------------------------- |
| The filter                       | `filter={"groups":[{"any":false,"conditions":[{"column":"ttl_unit","op":"eq","value":"months"}]}]}` |
| The sort                         | `sort=["-created_at"]`                                                                              |
| The search                       | `search="Fernway"`                                                                                  |
| The grouping, and the open group | `group="ttl_unit"`, `open="months"`                                                                 |
| The view                         | `kind="gallery"` or `"kanban"`; the grid when it is left out                                        |
| The columns                      | `view={"columns":[{"column":"name","width":240,"hidden":false,"frozen":true}]}`                     |

TanStack Router reads the address through a valibot schema, so a page is never handed an
arrangement it cannot draw.

## The rows

- **The grid** reads rows in windows of a hundred as the reader scrolls. A cell the reader may
  write is edited in place, pasted into, or filled by dragging its corner; every edit is
  staged, and the bar under the grid shows them until the reader reviews and runs the
  UPDATEs, each guarded by the version the reader saw. Columns are resized, reordered, hidden
  and pinned, and the arrangement is in the address.
- **Groups** are counted by PostgreSQL under the reader's rights and filter. An open group
  reads its own rows.
- **The gallery** draws rows as cards; **the kanban** draws one stack per value of the grouped
  column, and moving a card is a shown UPDATE.
- **Filters** are groups of conditions: every group is asked, and within one, all of its
  conditions or any one of them. A condition on a link asks which rows a row is linked to.
- **Layouts** are rows of `platform.layouts`: saved as a shown INSERT, removed as a shown
  DELETE, shared as PostgreSQL's policies on that table allow.
- **CSV**: the rows in view are saved as a file (Papa Parse); a file is added as one INSERT per
  row, matched by column name, a thousand rows at most.

## The row

The form is drawn from the table's columns: a key is a searchable select of the rows it may
point at, a join table is a multi-select of the rows the row is linked to (locked when the
reader may not write the join table), JSON is a JSON input, a list of text is a tags input,
and a column the reader may read and not write is read-only. Only what changed is written.
Beside the form: the row's id and stamps, the rows that point at it, and its versions, newest
first, with what each write changed. "Put back version 2" puts that version's values into the
form, for the columns the reader may change; nothing is written until the form is saved, as an
UPDATE under the version the reader saw, shown before it runs like any other. The Versions page
lists what writes ended across a schema; a table's owners also see the rows that were removed,
and may put one back, as an INSERT with its old id and values.

## The model and access

Everything PostgreSQL holds beside rows is a _kind_ (`kinds/`): how its rows are read, the
columns of its list, the JSON Schema of its form, and the statements a change of it is. A kind
is offered only where the catalog says the reader may change it, and PostgreSQL judges every
statement.

```ts
export const policies: Kind<PolicyInfo, PolicyForm> = {
  noun: 'policy',
  title: 'Row policies',
  read: async (db, where) =>
    (await db.query('SELECT * FROM platform.access_policies WHERE …')).rows,
  key: (row) => row.name,
  columns: [
    { key: 'name', title: 'Policy' },
    { key: 'command', title: 'Command' },
  ],
  form: (_where, signed) => ({
    schema: fields({ name: word('Name'), command: choice('Command', policyCommands) }),
  }),
  create: (form, where) => [policyOf(form, where)],
  remove: (row, where) => [dropPolicyStatement(where.schema!, where.table!, row.name)],
}
```

`<KindTable kind={policies} where={{ schema, table }} />` is then the whole section.

## The SQL page

A script is sent as one simple-protocol query on a login of its own: PostgreSQL splits it into
statements, runs them as one implicit transaction, and answers each; the page shows every
answer, and PostgreSQL's notices beside it. Explain shows a plan; Explain and measure runs the
statement and rolls it back. The editor is CodeMirror with PostgreSQL's dialect and the
reader's tables and columns for completion, mounted in a shadow root so that its styles are
constructed stylesheets rather than a `<style>` the policy refuses.

## Sign-in

Authorization code with PKCE against the one configured issuer, by openid-client, as a public
client. The token is held in memory and handed to PostgreSQL inside the login; a reload starts
signed out.

## Building a site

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
PLATFORM_DATABASE_NAME and PLATFORM_STATEMENT_TIMEOUT_MS.

## The browser surface

`_headers` carries `default-src 'self'`, `script-src 'self'`, `style-src 'self'`,
`font-src 'self'`, `img-src 'self'`, `object-src 'none'`, `connect-src` limited to the site,
the issuer and the relay, `frame-ancestors 'none'`, `base-uri 'none'` and `form-action 'self'`.
Only the dev mode adds `'wasm-unsafe-eval'`, for the in-page PostgreSQL. Keeping
`style-src 'self'` with packages takes four settings, each said where it is made:

- Mantine's theme variables and global classes are files (`withCssVariables={false}`,
  `withGlobalClasses={false}`, `theme.css`), its AppShell and responsive props are not used,
  and a dialog does not lock the page's scroll (which writes a `<style>`).
- The JSON Schema validator is never bundled (`vite.ts` aliases it away): it compiles code with
  `new Function`.
- CodeMirror lives in a shadow root.
- RevoGrid was tried and dropped: it writes `<style>` elements and fails under the policy.

The browser checks fail on any violation of the policy.

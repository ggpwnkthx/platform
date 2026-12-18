# Tutorial example

Tutorial is a site that teaches the interface: a small library in PostgreSQL, and a guided
tour over the pages that browse and change it. It is the example to open first — it is
published to GitHub Pages beside the others, and it runs in the page alone.

The tour is six chapters, forty-seven steps:

| Chapter                 | What it teaches                                                                                                   |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------- |
| **First look**          | Signing in as yourself, the frame of every page, the pane, and the rows of a table.                               |
| **Finding rows**        | Search, filters, the address that carries a view, and the palette.                                                |
| **Changing rows**       | A staged edit, the statements behind it, what the database refuses, and putting it right.                         |
| **What you can see**    | The same interface as another person: fewer rows, fewer columns.                                                  |
| **Dashboards**          | A dashboard made from the library's tables: its widgets, the statement that saves it, and whom it is shared with. |
| **The model behind it** | The administration, the rules in the database, roles, the SQL page, and the workflow.                             |

Every step says what to do, rings the thing to do it to, and goes on when the reader has
done it. **Show me** takes the reader to the step's page and presses what can be pressed
without writing anything or signing anyone out. What was done is kept in the browser alone.

## Run it

The site in its own folder, with PostgreSQL inside the page and no server at all:

```bash
bun --bun run --cwd examples/tutorial vite
```

Vite prints the address. Choose who to be; the coach is at the right of the page.

`bun run build:pages` writes it, with the campaigns example, to `.pages`, which the `Pages`
workflow publishes to `https://<owner>.github.io/<repository>/tutorial/`.

`bun run dev tutorial` runs it against a real stack — PostgreSQL, the platform's issuer and
the relay — on ports of its own (`5174`, `5433`, `5557`, `8082`), so that it and the
campaigns example can run side by side. A deployment has none of the page's own people: its
one person is the administrator (`PLATFORM_ADMIN`, or your `git config user.email`), who
makes everyone else on the Roles page, and the chapter on what a member sees says so where
it would have shown Sam and Riley.

## The library

One schema, `library`, owned by the group `librarians`. The group `members` reads it.

| Table       | Holds                                                             | A member may read                      |
| ----------- | ----------------------------------------------------------------- | -------------------------------------- |
| `members`   | The people who borrow; the address is the one they sign in with.  | Their own row.                         |
| `tools`     | What there is to borrow, its category, condition, cost and specs. | Every row, without `replacement_cost`. |
| `tags`      | The words a tool is tagged with.                                  | All.                                   |
| `tool_tags` | Which tools carry which tags: a link table.                       | All.                                   |
| `loans`     | A tool, to a member, from a day.                                  | Their own loans.                       |

`library.loan_overview` is a view over the three tables that hold a loan's names. The rules
are the ones the tour shows being kept:

- a tool's `category` and `condition` are held to a few words by `CHECK` constraints, which
  the interface reads back as the choices it offers;
- a loan may not be due, or returned, before the day it was lent (`loans_dates_check`);
- a loan that says nothing of when it is due is due a fortnight after it is lent — a trigger,
  which the Workflow page draws as a flow that starts by itself;
- a member sees their own rows and loans, and the columns of `tools` that the library grants
  them; a table they hold only columns of is not in their pane, and they open it by its
  address.

The rows are made up, and their dates are written relative to today, so that there is
always a loan out, a loan late and a loan returned. They are put in by the server's own
user, so each says it was made by `postgres`; a row written in the interface says the name
of the person who wrote it.

The people of the page (`dev/people.sql`, in `platform.json`'s `pglite.sql`) are
`librarian@example.com`, who owns the library and administers roles, and `sam@example.com`
and `riley@example.com`, who are members. A server is given none of them.

## How the coach works

The coach is the site's own component, given to the interface to draw over its pages
([`registerOverlays`](../../packages/ui/README.md#a-sites-own-layer)). It is drawn inside the
interface's theme, over the sign-in screen and over every page, and it is given nothing
else: it finds what it points at in the page, as a person would, and learns what the reader
has done from the page and the address.

| File                               | What it is                                                                                                                                                                                                                           |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`index.tsx`](coach/index.tsx)     | What `platform.json` names (`extensions`): it registers the coach.                                                                                                                                                                   |
| [`steps.tsx`](coach/steps.tsx)     | The tour: its chapters and steps. A step says what to do, what to ring, how it is known to be done, what **Show me** does, and what to say when it does not apply.                                                                   |
| [`Coach.tsx`](coach/Coach.tsx)     | The panel: the step, the chapters, the way on, and where the panel sits so that it is never over what the step points at, nor over a dialog that is open.                                                                            |
| [`Ring.tsx`](coach/Ring.tsx)       | The ring around what a step points at. It lets the pointer through, and follows the thing as the page moves.                                                                                                                         |
| [`find.ts`](coach/find.ts)         | Finding a thing by the role and the name a person would use for it. It knows no class or id of the interface's own.                                                                                                                  |
| [`watch.ts`](coach/watch.ts)       | What the page is like now, and what has happened since the step began: the address, who is signed in, the dialog that shows statements, notifications, and whether a change is waiting to be reviewed or was written as it was made. |
| [`act.ts`](coach/act.ts)           | What **Show me** does: go to an address, press a button, write in a box — waiting for it to be drawn, as a person would.                                                                                                             |
| [`progress.ts`](coach/progress.ts) | What was done, in this browser's own storage.                                                                                                                                                                                        |

A step is done when something a person could see is true — the address names the table, the
bar under a list says a row is changed, the dialog holds a refusal — and not before it has
been shown for a moment, so that what was already so is not taken for a doing. A step with
no way of being done is one to read and go on from.

## Add a step

Steps are in [`coach/steps.tsx`](coach/steps.tsx), in the order they are walked. A step:

```ts
{
  id: 'filter',
  title: 'Filter',
  body: <>…</>,
  aim: { role: 'button', name: /^Filter/ },
  done: (now) => conditions(now) > 0,
  show: () => click({ role: 'button', name: /^Filter/ }),
  hint: <>…</>,
}
```

The browser check walks every step as a learner would, so a step that no longer matches what
the interface draws fails there. From the repository root, where its configuration
(`e2e/playwright.config.ts`) is named:

```bash
bunx playwright test -c e2e/playwright.config.ts --project=tutorial
```

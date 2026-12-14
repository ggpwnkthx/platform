# The look of the interface

What the interface is made of, and what may be decided where. A page says what is done; the
theme, the tokens and the components of `src/ui` say how it looks. This is the vocabulary;
`README.md` says how a site brings its own.

## Where a decision is made

| Decision                                                         | Made by                                                                                       | Enforced by                                                                             |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Colours, type, radius, spacing, shadows                          | `src/theme.ts` (Mantine's theme, and the `--platform-*` variables)                            | a test: the hand-written rules name no colour, corner, shadow or type size of their own |
| The frame's sizes, the corners and type of what is drawn by hand | the measures in `src/theme.ts`                                                                | the same test                                                                           |
| What a badge, an icon button and a close button look like        | `components` in `src/theme.ts`                                                                | a test: no page says `variant` or `size` for them                                       |
| The buttons and inputs of a list's controls                      | `src/ui/controls.tsx` (`ToolButton`, `ToolButtonTo`, `DangerButton`, `DangerIcon`, `control`) | a test: no page says what a control already is                                          |
| A wait, an empty place, a refusal                                | `src/ui/Page.tsx` (`Loading`, `Waiting`, `Empty`, `Refusal`)                                  | a test: nothing outside `src/ui` imports Mantine's `Loader`                             |
| A drawer, a dialog, their buttons, what Escape closes            | `src/ui/Overlay.tsx`, `src/ui/layers.ts`                                                      | a test: nothing outside `src/ui` imports Mantine's `Modal` or `Drawer`                  |
| A list's controls, its count, its grid                           | `src/data/toolbar/Toolbar.tsx`, `RowCount`, `src/ui/RowGrid.tsx`                              | by construction: both lists call them                                                   |
| A page's own layout                                              | Mantine components and their props                                                            | two lint rules (`rules/`): no intrinsic elements, no `className` or `style`             |

Nothing in `src/theme.css` decides a colour of one scheme: a rule names a token, and the
token is written for each scheme in `src/theme.ts`. A ground a page paints itself
(`bg="…"`) names a token too, never a shade of Mantine's palette.

## The scale

- **Type** — Mantine's sizes (`xs` 12, `sm` 14, `md` 16). Text is `sm` unless it is a
  heading, a label over a value (`xs`, dimmed) or the fine print of the diagram
  (`--platform-text-fine`).
- **Space** — Mantine's spacing (`xs` 10, `sm` 12, `md` 16, `lg` 20, `xl` 32). A page's
  padding is `lg`; a panel's is `md`; a bar under a list is `xs`.
- **Corners** — `defaultRadius: 'sm'` for Mantine's components; `--platform-radius-card`
  (`md`) for what is drawn by hand; `--platform-radius-pill` for a name on a border.
- **Icons** — `lucide-react`, `14` beside a control's label, `16` in a button of a page's
  own, `12` in the diagram's marks.
- **Headings** — a page's is `Title order={1} size="h2"`; a section's inside a page is
  `order={2}` at `h4` or `h5`, never a number set as a heading. A page whose name the pane
  beside it already says — the rows of a table, every page of the administration — is drawn
  `quiet`: the heading stays for those who read a page by its headings and takes no room,
  and what may be done on the page is still drawn.

## The states of a read

| State                                    | Drawn as                                                                    |
| ---------------------------------------- | --------------------------------------------------------------------------- |
| Waiting                                  | `Loading` — a small loader, centred, `role="status"`, named "Reading"       |
| Waiting, for something that can be named | `Waiting` — the loader beside the words it waits for, `role="status"`       |
| Refused                                  | `Refusal` — a red alert with PostgreSQL's own words and its SQLSTATE        |
| Empty                                    | `Empty` — dimmed words; a grid says it across its width                     |
| Held                                     | a control's `variant="light"`, or a bar under the list with `role="status"` |

A read that fails is never dimmed text: it is a refusal, wherever it happens.

## The dialogs

- **`Sheet`** — a drawer from the right for the one thing chosen in a list. It says what it
  is, what it is for and what may be done with it, and holds tabs or a form. `lg` for a
  form, `xl` for a list.
- **`Dialog`** — over everything, for the statements a write runs. `zIndex` above the
  drawers, which may open it.
- **`DialogActions`** — Cancel, then the one thing that is done. A write is never run from
  the page: it is reviewed as statements first.
- **Escape** closes what is on top (`useEscapeTop`), and nothing else: a statement opened
  from a drawer closes alone, and the drawer stays.

## The lists

Every list — a table's rows, an answer to SQL, the objects of a schema — is drawn by the
same three parts: `Toolbar` (search, filter, columns, group by, CSV, then what this list
has besides, then its tools at the end, and under them what the list is held to in words),
`RowGrid` (the arrangement, the sort, the heading's menu, the range of cells chosen and
what is copied of it, the bar that sums them, the empty grid) and `RowCount` ("9 rows",
"3 of 40 rows").

## What removes, and what is current

- **Removes** — `DangerButton` at the foot of a form or in a bar, `DangerIcon` among a row's
  buttons. Both are red; neither asks twice, because the statement is shown before it runs.
- **Current** — a pane's link is a chip tinted with the page's own words; a control that is
  held is `variant="light"`; a link that is the page says `aria-current="page"`.

## Seeing a change

`bun run look` draws the pages of the development site in both schemes and compares them
with the images in `e2e/look`. A change in the look that no test names shows up there; a
change that is meant is kept by `bun run look:update`. What the development site's data
holds of the moment it was made — a row's id, its stamps, a date written relative to now —
is masked, so that only the look is compared.

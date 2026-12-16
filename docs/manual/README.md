# Platform user manual

Platform is a browser interface for a PostgreSQL database. You use it to look through
tables the way you would look through a spreadsheet, change rows, see what a row looked
like before, and copy rows in and out as CSV files. Its **Workflow** section shows what
the database does by itself, and how its tables, views and functions depend on each
other. Its **Dashboards** section holds the pages people build out of those tables and
share with each other. Administrators also use it to manage who can see and change what.

Three things make Platform different from a spreadsheet:

- _You see what you are allowed to see._ Every page runs as you. Two people can open
  the same table and see different rows and different columns. A missing row or column
  usually means you don't have access to it, not that something is broken.
- _Every change shows its SQL before it runs._ When you change something, Platform
  shows the database statement it will run (SQL), and nothing happens until you click
  **Run**. You don't need to read SQL to use Platform, but it is always there to check.
- _The database has the last word._ The database checks every change when you run it.
  If a change breaks one of its rules, the database refuses it and Platform shows you
  why. Nothing is half-saved.

The examples in this manual use the Campaigns demo: advertisers, contracts, campaign
objectives, audiences and markets, shared between agency teams (called _tenants_):
Northwind, its child tenant Northwind West, and Contoso. Each site built on Platform
brings its own name, logo, colours, fonts and words, so the pictures show the Campaigns
site's look; see [About the screenshots](#about-the-screenshots).

## Contents

1. [Getting started](getting-started.md): signing in, with an email address and a
   password or through your organization, and what to do when the sign-in doesn't go
   through; the page layout, the **Data**, **Workflow** and **Dashboards** sections, the
   **SQL**, **Admin** and **Settings** pages in the menu under your name, the **Find…**
   palette (Ctrl+K), the light and dark looks of the page, and what you have chosen for
   yourself.
2. [Browsing data](browsing-data.md): grid, gallery and kanban views, search, filters,
   sorting, grouping, columns, saved layouts, and sharing a view by its address.
3. [Editing data](editing-data.md): changing cells, paste, copy and fill, **Save
   changes…** and **Save**, the row form, new rows, pickers for related rows, JSON fields,
   removing rows, and what a refused change looks like.
4. [Row history](row-history.md): seeing earlier versions of a row and putting one back.
5. [Importing and exporting CSV](csv.md)
6. [What you can see, and why](what-you-can-see.md)
7. [The workflow page](workflows.md): what the database does by itself, the flows and the
   steps they lead to, what a workflow is short of, and adding a trigger, a function, a
   view, a publication or a manual link.
8. [Dashboards](dashboards.md): reading a dashboard and its widgets, narrowing one for
   yourself, and making, arranging, saving and sharing one of your own.
9. [The SQL page](sql.md) (for people who write SQL): running a script, the query plan,
   refused statements, and signing in to `psql` to run SQL from a terminal.
10. [Administration](administration.md): the overview, sessions, roles, schemas, the
    diagram, storage and extensions.
11. [Changing tables and permissions](changing-tables.md): columns, privileges, row
    policies, group members and new people.

## The demo people

Most screenshots are taken in the development version of Platform, which offers four demo
people to sign in as:

| Person              | Role in the demo                                                                                                    |
| ------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `admin@example.com` | Administrator and operator of the platform. Belongs to the groups that own the four schemas, and sees every tenant. |
| `alice@example.com` | Planner for Northwind, and so also for its child tenant Northwind West.                                             |
| `bob@example.com`   | Planner for Contoso.                                                                                                |
| `carol@example.com` | Viewer for Northwind West. Can't see commercial terms (CPM and budget).                                             |

A _planner_ can add and change advertisers, contracts, objectives, markets and
matchbacks. A _viewer_ can read but not change anything. Both see only the rows of the
tenants they belong to, and of their child tenants.

## Who sees what

This table compares the four demo people on the pages, tables and columns that differ
between them. Row counts are for the demo data as it is installed.

| Page, table or column                                                                        | admin                                                          | alice                                  | bob                                    | carol                                       |
| -------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | -------------------------------------- | -------------------------------------- | ------------------------------------------- |
| Tenants whose rows you see                                                                   | All three                                                      | Northwind, Northwind West              | Contoso                                | Northwind West                              |
| **Advertisers** rows                                                                         | 8                                                              | 5                                      | 3                                      | 3                                           |
| **Contracts** rows                                                                           | 4                                                              | 3                                      | 1                                      | 1                                           |
| **Objectives** rows                                                                          | 9                                                              | 6                                      | 3                                      | 3                                           |
| **Objectives**: **CPM** and **Budget** columns                                               | Shown                                                          | Shown                                  | Shown                                  | Not shown                                   |
| **Objectives** in the pane, and its rows in the **Find…** palette                            | Listed                                                         | Listed                                 | Listed                                 | Not listed (open its rows by their address) |
| **Objective overview** view                                                                  | 9 rows                                                         | 6 rows                                 | 3 rows                                 | Refused: permission denied                  |
| **Audiences** rows                                                                           | 9                                                              | 6                                      | 3                                      | 3                                           |
| **Markets** rows                                                                             | 10                                                             | 7                                      | 3                                      | 4                                           |
| **Geoframes** rows (places are shared)                                                       | 66                                                             | 66                                     | 66                                     | 66                                          |
| **Matchbacks** rows                                                                          | 3                                                              | 1                                      | 2                                      | 0                                           |
| **New row** and importing rows on advertisers, contracts, objectives, markets and matchbacks | Yes                                                            | Yes                                    | Yes                                    | No                                          |
| **New row** on tenants and audiences                                                         | Yes                                                            | No                                     | No                                     | No                                          |
| Changing cells in the grid                                                                   | Yes                                                            | Yes, on the tables planners may change | Yes, on the tables planners may change | No                                          |
| **Admin** overview: roles counted                                                            | 33 (5 people, 28 groups)                                       | 4 (1 person, 3 groups)                 | 4 (1 person, 3 groups)                 | 4 (1 person, 3 groups)                      |
| **Admin** > **Roles**: which roles are listed                                                | Every role                                                     | Her own and her groups                 | His own and his groups                 | Her own and her groups                      |
| **Add role**, **Add table**, **Remove schema**                                               | Yes                                                            | No                                     | No                                     | No                                          |
| **Workflow**: flows listed                                                                   | All 20                                                         | All 20                                 | All 20                                 | All 20                                      |
| **Workflow** > **New**: what may be made                                                     | Trigger, function or procedure, view, publication, manual link | Nothing                                | Nothing                                | Nothing                                     |
| SQL page: `SELECT cpm FROM campaigns.objectives`                                             | Runs                                                           | Runs                                   | Runs                                   | Refused (42501)                             |

Screenshots of the same page as two different people are in
[What you can see, and why](what-you-can-see.md): the advertisers as alice and as bob,
and the objectives as alice and as carol. What a planner is shown of the workflow is in
[The workflow page](workflows.md#what-you-may-make).

## About the screenshots

Every screenshot is taken by a script in `e2e/manual/`: one per chapter, and one more for
the sign-in pictures. Most are taken in the development version of Platform, where
PostgreSQL runs inside the page and you sign in by choosing a demo person.

The sign-in pictures are the exception. The development version has no sign-in pages, so
they are taken from the published site and the platform's own sign-in service
(`e2e/manual/sign-in.capture.ts`, with the service set up by `e2e/manual/issuer.ts`). That
service offers two ways to sign in: an email address with a password (alice has one),
and a stand-in for an organization's own sign-in called **Example SSO**, which the
pictures show but never follow.

To take them all again after the interface changes, run this from the repository root:

```bash
bun run manual:capture
```

It builds and starts the development version, the published site and the sign-in
service, unless they are already running. Stop `bun run dev` first: its sign-in service
offers other ways to sign in, and the sign-in pictures need the manual's own.

The pictures show the Campaigns example site's own look: its name and logo (the
**Campaigns** mark in the header), orange buttons and highlights, its own red, green and
blue, Roboto text and Figtree headings, and its own words on the sign-in pages. The site
sets these in `examples/campaigns/theme/index.ts` and `examples/campaigns/sign-in.tsx`.
Another site's Platform has the same pages and buttons, but in its own look.

The pictures are in the light look of the page, except the one in
[Getting started](getting-started.md#light-and-dark), which shows the dark one.

Values that change every time the demo is installed or a picture is taken, such as row
IDs, the exact time a row was made or changed, and the code psql prints when it signs
in, are covered with a plain grey box.

One thing can't be captured in the development version. Its place in the text is marked
**Screenshot needed**: the **Sessions** page with other people connected
([Administration](administration.md#see-who-is-connected)).

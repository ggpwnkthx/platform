# Dashboards

This chapter shows you how to read a dashboard, narrow one for yourself, and make,
arrange, save and share one of your own.

**Dashboards** is a section of its own in the header, beside **Data** and **Workflow**. A
dashboard is a page someone builds out of the tables they may read: numbers, charts, lists
and cards of words, drawn from what the database says now. Nothing of what a widget shows
is kept. A dashboard holds a name, notes, whom it is shared with, and what each widget asks
for — the table or view it is drawn from, the columns it asks of, and how it is drawn — and
every reader's own PostgreSQL answers. So a dashboard is always current, and two people who
open the same one are shown their own rows.

The pictures in this chapter are taken as alice, a planner for Northwind, and the
dashboards are drawn from the **Objectives** table.

## The dashboards you may see

Click **Dashboards** in the header. The page lists what you may see, and the pane beside it
lists the same:

- **Yours** are the dashboards you made.
- **Shared with you** are those others made and shared with you.
- An operator of the platform is shown **Others’** as well: every dashboard on the server.

Each card says what the dashboard is called, what it is for, and who made it and whom it is
shared with.

![The Dashboards page as alice: her own Northwind dashboard under Yours, and The terms and What is owed under Shared with you, each made by admin@example.com and shared with public.](images/dashboards/01-list.png)

_Alice's dashboards: her own **Northwind**, and two that the administrator shared with
everyone. The pane lists the same three._

## Read a dashboard

Click a dashboard to open it. The page says what it is called, what it is for, and who made
it and whom it is shared with; under that are its widgets, on a board twelve columns wide.
Each widget is drawn as wide as it asks to be. Where there is less room a widget narrows to
half the board before it takes the whole of it, so two still stand side by side on a narrow
window, and on a phone each takes the whole width. The widgets draw themselves one at a
time, so a dashboard of charts stays answerable while it is read.

![The What is owed dashboard as alice: a number, Impressions owed 6,550,000, and under it a table of the six objectives with their impressions owed.](images/dashboards/02-dashboard.png)

_**What is owed**, made by the administrator and shared with everyone: a number, and the
rows it is of. In a table widget the first cell of a row that has a key opens that row's
own page._

### The kinds of widget

Sixteen kinds are drawn, in five groups.

| Kind                        | What it shows                                                                                                                                                                                                                                                      |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Stat**                    | One number, or several: what each of its metrics comes to over the rows its filter allows — a sum, an average, a minimum, a maximum, or a count of the rows. A line may be drawn behind the number, by the day, week, month, quarter or year of a column of dates. |
| **KPI row**                 | Several numbers side by side, each of the rows its own filter narrows it to.                                                                                                                                                                                       |
| **Progress**                | One number against a target, and how much of the way to it is filled.                                                                                                                                                                                              |
| **Change**                  | One number since the period began, against what it came to over the same stretch of the period before: a month three days old is held against the first three days of the month before.                                                                            |
| **Ratio**                   | One number as a share of another.                                                                                                                                                                                                                                  |
| **Table**                   | The rows themselves, in the grid every list is drawn in: searched, filtered, sorted, grouped and exported where they are.                                                                                                                                          |
| **Recent**                  | The newest rows, one line each, with how long ago each belongs.                                                                                                                                                                                                    |
| **Bar**, **Line**, **Area** | What the metrics come to for each group of a column, and for each series a second column splits the groups into. A bar may stand on the one before it and run across the card; an area may stand on the one before it.                                             |
| **Pie**                     | One metric: a slice for each group, drawn as a ring where it is asked for.                                                                                                                                                                                         |
| **Heatmap**                 | Each group of a column as a row and each of its series as a column; the shade of a cell says how much of the most it holds, and the cell says what that is.                                                                                                        |
| **Pivot**                   | The same groups as a table, with the whole of each row and column.                                                                                                                                                                                                 |
| **Histogram**               | How the values of a number column are spread over equal buckets.                                                                                                                                                                                                   |
| **Scatter**                 | A point for each row, at the two numbers it holds.                                                                                                                                                                                                                 |
| **Text**                    | Words, and a link: to a table or view, or to another dashboard you may read. It is drawn from no table.                                                                                                                                                            |

A chart is one picture to those who do not see it, and says in words what it shows: what it
is of, how many groups it holds, and which of them is the largest. Nothing of it is
animated. A value that is not there — the sum of no rows — is not drawn as a zero: a bar
has no height, and a line passes over it.

A widget the interface cannot read, or one of a kind it does not draw, says so where it
stands, and the rest of the dashboard is drawn.

### What you may do with a widget

The button at the top right of a widget's card opens what may be done with it. **Full
screen** draws the widget as large as the page; **Escape** closes it.

![The panel of the Budgets by objective chart: Full screen, then How it is drawn, with Legend, Grid lines and Tip that follows the pointer ticked, and As the dashboard has it.](images/dashboards/13-chart-panel.png)

_For a chart the panel also says how it is drawn. What you choose here is your own: it is
kept with your settings in the database, as a choice of colour scheme is, and the dashboard
is not written to. **As the dashboard has it** gives the choice back._

![The Budgets by objective chart at full screen: two bars, for the two Quillon objectives, with the legend under them.](images/dashboards/14-full-screen.png)

_A chart at full screen. Here alice has narrowed the dashboard to the Quillon objectives
with her own filter, so the chart draws two bars and not five._

## Narrow a dashboard for yourself

**Your filter** narrows a dashboard for you alone. Click it, choose a relation the
dashboard is drawn from, and hold its rows to conditions, made as any filter is. Every
widget drawn from that relation then shows the rows that answer them, as well as its own
filter.

![The Your filter drawer: Relation Objectives, and a condition being made — Name contains Quillon.](images/dashboards/11-your-filter.png)

_**Your filter** asks a relation of the dashboard, and the conditions its rows are held to.
What you choose is in force at once._

The page says which relations are narrowed and by how many conditions, and the button
counts them. A filter of your own is kept with your settings, as the way you draw a chart
is: it follows you to the next browser, and is written to no dashboard. **Give it up**
takes it away.

![The What is owed dashboard narrowed by alice's own filter: Impressions owed 3,800,000, the two Quillon objectives, and the chart of their budgets.](images/dashboards/12-narrowed.png)

_Narrowed to the two objectives whose name contains "Quillon": the number, the rows and the
chart all answer the same filter._

## Copy a dashboard

**Copy** makes you a dashboard of your own from one you are reading — as a shown statement,
like every change. The copy is shared with nobody until you say otherwise, and you are
taken to its builder.

## Make a dashboard

1. Click **Dashboards**, then **New dashboard**. The builder opens for a dashboard that is
   not made yet.
2. Give it a **Name**, and, if you like, **Notes** on what it is for.
3. Choose who it is **Shared with** — see [Share a dashboard](#share-a-dashboard).

![The builder for a dashboard not made yet: Name Northwind, Notes, Shared with planners, Save and Discard changes at the top right, and Add widget below.](images/dashboards/05-builder-new.png)

_The builder: what the dashboard is called, what it is for, whom it is shared with, and its
widgets. Nothing is written as you work._

### Add a widget

1. Click **Add widget**. A drawer opens for the widget.
2. Give it a **Name** and choose its **Kind**.
3. Choose the **Schema** and the **Relation** it is drawn from — a table or a view you may
   read. A **Filter** may hold its rows to conditions of the relation's own columns.
4. Fill in what the kind asks for. A stat adds up one or more metrics: a count of the rows,
   or a sum, average, minimum or maximum of a number column. A chart names the column its
   groups are named by, the column that splits each group into series, and the order the
   groups are drawn in. A table names the columns it shows, the column it is ordered by,
   and how many rows it reads.
5. Click **Done**.

![The New widget drawer with a stat being made: Name, Kind, Schema Campaigns, Relation Objectives, Filter, What it adds up — Sum of Budget — and the width; behind it the card shows Sum of Budget 87,562.50.](images/dashboards/06-widget-drawer.png)

_A widget is drawn as it is made: the card on the board shows what the drawer holds while
you choose. What the drawer holds is the builder's own until you click **Done**; closing it
any other way — **Escape**, its cross, **Cancel**, the back button — asks what is to become
of it rather than losing it._

### Arrange the widgets

Each card has a handle at its left and an edge at its right.

- Drag the handle to another place on the board, or press the arrow keys while it is
  focused: left and up are earlier, right and down are later.
- Drag the edge to make the widget as wide as the column the pointer is over. The arrow
  keys make it one column narrower or wider, and **Home** and **End** the least of the
  board and the whole of it.
- Click a widget's name to change it where it stands. **Enter** or leaving the box keeps
  what you wrote; **Escape** leaves it as it was.

![The builder with a number and a chart side by side, each with its handle and its edge, the table widget under them, and "4 changes are not saved."](images/dashboards/07-builder.png)

_The board: a number and a chart share the first row, and the table takes the whole of the
next. The builder says how many changes are not saved._

The button at the top right of a card also offers what may be done with that widget:
**Settings**, **Duplicate**, **Move earlier**, **Move later**, its **Width** in steps, and
**Remove**. A widget you take away may be **put back** until the draft is saved or thrown
away.

![The panel of the What they come to widget in the builder: Full screen, then Change it — Settings, Duplicate, Move earlier, Move later, Width 4 of 12, and Remove.](images/dashboards/08-widget-panel.png)

_What may be done with one widget, in the builder._

### Save it

Nothing is written until you click **Save**. Saving is a change like any other: Platform
says in words what it will do, and shows the statement it will run.

![The statement dialog for the first save: Make dashboard Northwind, what it does in words, the INSERT statement and its values, and Cancel and Make.](images/dashboards/09-review.png)

_The first save makes the dashboard, with each of its widgets, and says so. **Show the
SQL** opens the statement. The values it is given are the dashboard itself: its name, its
notes, whom it is shared with, and what its widgets ask for._

Click **Make** to run it. Every save after that changes the dashboard under the version it
was read at, so a save made in another session meanwhile is not written over.

The builder keeps your draft in the browser beside the dashboard, so a page closed or
loaded again mid-way finds it and says so. **Discard changes** gives the draft up for what
is saved, and **Remove** takes the dashboard away. **View** shows the dashboard as everyone
who may read it is shown it.

![The Northwind dashboard as alice saved it: her number, the rows of the objectives, and the chart of their budgets, with Your filter, Copy and Edit at the top.](images/dashboards/10-dashboard.png)

_**Northwind** as it is read: what it is called, what it is for, who made it and whom it is
shared with, and its widgets. **Edit**, for its maker and for an operator, opens the builder
again._

## Share a dashboard

**Shared with** says who may read a dashboard besides its maker: nobody, a role (a person
or a group), or — for an operator — everyone. Sharing is a change like any other, and the
statement says what it will do.

![Bob's Dashboards page: Northwind under Shared with you, made by alice@example.com and shared with planners.](images/dashboards/15-shared-bob.png)

_Alice shared **Northwind** with the planners, and bob, a planner for Contoso, is shown it
under **Shared with you**._

A dashboard is shown only to those who may read every table, view and column it names, so
that nothing in it — a filter's value, a widget's name — tells a reader of a column they
may not read. A card of words names no relation, and is shown to everyone the dashboard is
shared with; a link in one names a relation, and is shown to those who may read that. A
dashboard that names a table or a column that is gone is its maker's and an operator's alone
until it is mended.

## What each reader sees

Every widget is answered by the reader's own PostgreSQL, with the rows their row security
lets them see. Alice and carol open the same dashboard and read different numbers, and a
dashboard that names a column carol may not read is not shown to her at all.

![The Dashboards page as carol: only What is owed, under Shared with you; The terms is not listed.](images/dashboards/03-list-carol.png)

_Carol, a viewer for Northwind West, is shown one of the two dashboards the administrator
shared: **The terms** adds up the budgets, and she may not read the budget._

![The What is owed dashboard as carol: Impressions owed 2,300,000, and the three objectives she may see.](images/dashboards/04-dashboard-carol.png)

_The same dashboard as carol: the number comes to what her own three objectives come to,
and the rows are hers alone._

The rules behind this are in
[What you can see, and why](what-you-can-see.md).

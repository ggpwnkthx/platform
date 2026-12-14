# Browsing data

This chapter shows you how to look through a table: search it, filter it, sort and group
its rows, choose its columns, switch between the grid, gallery and kanban views, and save
or share the arrangement you made.

The examples use alice and the **Audiences** table in the **Audiences** schema.

## Read the grid

When you open a table, its rows appear in a grid, much like a spreadsheet.

![The Audiences table in the grid as alice: six rows, with the toolbar above them.](images/browsing-data/01-grid-overview.png)

_The **Audiences** table as alice sees it: six rows, the toolbar above them, and "6 rows"
at the bottom._

- Each row starts with a check box (to choose the row, see
  [Remove rows](editing-data.md#remove-rows)) and an open icon (to open the row's form).
- The column headings are the columns' display names. Some columns are hidden at first;
  **Columns (13 of 19)** says how many are shown.
- An empty value shows as a dash (—).
- The line under the grid says how many rows there are, for example **6 rows**, or how
  many Platform has read out of how many there are, for example **100 of 240 rows**.
  Platform reads 100 rows at a time and reads more as you scroll down. A table is counted
  up to 10,000 rows; past that the line says **more than 10,000 rows**.
- A list holds 5,000 rows at most. When a table has more, a note under the grid says so:
  narrow the search or the filter to reach the others, or export them all (see
  [CSV](csv.md)). You can change the number in
  [your settings](getting-started.md#your-settings).

The toolbar above the grid holds everything this chapter describes, from **Search…** to
**CSV**, which saves the rows in view to a file; see [Importing and exporting
CSV](csv.md). Under the toolbar, what the list is held to is said in words: each
condition of the filter, the words searched for, and the order the rows are in. A cross
beside one takes it off.

## Search

The **Search…** box looks for your words in every column you may search.

1. Click **Search…** above the grid.
2. Type a word. The grid updates as you type.
3. To see every row again, clear the box.

![The Audiences grid after typing "Quillon" in the search box: two rows match.](images/browsing-data/02-search.png)

_Searching for "Quillon" leaves the two Quillon Home Furnishings audiences._

## Filter rows

A filter keeps only the rows that meet your conditions. A condition is a column, what is
asked of it, and a value.

To add a filter:

1. Click **Filter**. The panel opens on a condition ready to be made.

   ![The filter panel with a new condition: Name, is, and an empty value.](images/browsing-data/03-filter-new-group.png)

   _A new condition starts on the first column, and asks nothing until it has a value._

2. In the first box, choose the column, for example **Unit**. Type in the box to find a
   column by name.
3. In the second box, choose how to compare. The choices depend on the column: for
   **Unit** they are **is**, **is not**, **is empty**, **is not empty**, **is one of** and
   **is none of**; a text column such as **Name** also has **contains**, and a number
   column **is more than**.
4. In the third box, give the value. The box is made for what the column holds:

   | The column holds                          | The value is                                               |
   | ----------------------------------------- | ---------------------------------------------------------- |
   | One of a few set values, such as **Unit** | Chosen from a list; several for **is one of**              |
   | A number                                  | Typed as a number                                          |
   | Yes or no                                 | Chosen: **Yes** or **No**                                  |
   | A day, or a day and a time                | Picked from a calendar, or typed as `2026-12-01 09:30`     |
   | A row of another table                    | Picked from a list of those rows, found by name            |
   | Text                                      | Typed; for **is one of**, press **Enter** after each value |

   ![The filter panel with one condition: Unit is weeks.](images/browsing-data/04-filter-menu.png)

   _One condition: **Unit** **is** `weeks`._

5. To add another condition, click **Condition**. With two or more, choose whether a row
   must meet **all of these** or **any of these**.
6. Click outside the panel, or press **Escape**, to close it.

> **Note:** A condition applies as soon as it has a value, and not before: the rows stay
> as they are while you choose the column and how to compare. A condition that is still
> without a value when you close the panel is dropped.

While a filter is on, the button shows how many conditions it has, for example
**Filter (1)**.

![The Audiences grid filtered to one row, Bell Road appliance shoppers, with the Filter (1) button shaded.](images/browsing-data/05-filtered.png)

_With the filter on, one audience is left and the shaded button reads **Filter (1)**._

To remove a condition, click the **×** at the end of its line. To remove the whole filter,
click **Clear**.

### Groups of conditions

Most filters need one group. Use a second when some conditions are **all of these** and
others **any of these**: click **Group of conditions**. Each group has its own choice of
**all** or **any**, and a row must pass **every** group. To remove a group, click the
**×** at its top right.

### Filter by the rows a column reaches

A column that points at a row of another table — a key — or that links a row to rows of
another table is chosen in the first box like any other column. The second box then
offers two kinds of question.

- **The rows themselves.** Choose **is** or **is not** for a key, or **has any of**,
  **has none of** or **has all of** for a link, and pick the rows in the third box: it is
  a list of the rows you may read, searched by name as you type.
- **What the rows hold.** Choose **has a row whose**, **has no row whose** or **has only
  rows whose** for a link, or **points at a row whose** or **points at no row whose** for a
  key. A second line appears under the condition, with a column of the related rows, how
  to compare it, and the value. It starts on the column those rows are named by.

So **Tags** **has a row whose** **Title** **is** `sofa` keeps the audiences tagged `sofa`,
and **Advertiser** **points at a row whose** **Title** **contains** `Quillon` keeps the
objectives of the Quillon advertisers. Only the columns of those rows that you may read
are offered.

The column on the second line may itself point at a row or link to rows, and can be
asked the same two kinds of question. Choose **points at a row whose** there and a third
line appears: **Tenants** **has a row whose** **Parent** **points at a row whose**
**Title** **is** `Northwind` keeps the contracts of the tenants under Northwind.

> **Note:** A condition follows at most three relations, one under another. The last one
> can only be asked about the rows themselves, so the lines stop there.

## Sort rows

1. Click a column heading. The rows are sorted by that column, smallest or earliest
   first, and an arrow appears in the heading.
2. Click the heading again to sort the other way.

![The Audiences grid sorted by Name, with an arrow in the Name heading.](images/browsing-data/06-sorted.png)

_Sorted by **Name**: the arrow in the heading shows the direction._

When you haven't chosen a sort, the newest rows come first.

## Choose the columns

1. Click **Columns**.
2. Tick a column to show it, or untick it to hide it.
3. Tick **pin** beside a column to keep it at the left while you scroll sideways.
4. Press **Escape** or click outside the menu to close it.

The list scrolls. The columns hidden at first, such as **Id**, **Created at** and
**Version**, are at its end.

![The Columns menu: a ticked check box for each shown column, from Name to Last device count, and a pin check box beside each.](images/browsing-data/07-columns-menu.png)

_The **Columns** menu, with a check box to show each column and another to **pin** it._

You can also change the grid directly:

- Drag a column heading left or right to move the column.
- Drag the right edge of a heading to make the column wider or narrower.

## Group rows

Grouping puts rows with the same value together, with a count for each group.

1. Click **Group by…** and choose a column, for example **Unit**.
2. Click a group to open it and see its rows. Click it again to close it.
3. To stop grouping, click the **×** in the **Group by…** box.

![The Audiences grouped by Unit: days (1) open, months (4) and weeks (1) closed.](images/browsing-data/08-grouped.png)

_Grouped by **Unit**: **days** is open, **months** and **weeks** show their counts._

The counts come from the database, so they include every row you may see that matches
your search and filter, not just the rows read so far.

## Switch to the gallery or the kanban

The **Grid**, **Gallery** and **Kanban** switch above the rows changes how they look.

### Gallery

**Gallery** shows each row as a card with its name and a few of its columns. Click a
card's name to open the row.

![The Audiences as cards in the gallery.](images/browsing-data/09-gallery.png)

_The same six audiences as cards in the **Gallery**._

### Kanban

**Kanban** shows the rows as cards in stacks, one stack for each value of the column
you group by.

1. Click **Kanban**.
2. If you haven't grouped the rows yet, Platform says "Choose a column to group by: each
   of its values is a stack." Choose a column in **Group by…**.

![The Audiences in kanban stacks by Unit: days with one card, months with four, weeks with one.](images/browsing-data/10-kanban.png)

_The kanban grouped by **Unit**: one stack each for **days**, **months** and **weeks**._

Where you may change every column of the table, each card has a **Move** button that
moves it to another stack. alice may change only some of an audience's columns, so her
cards in the picture have no **Move** button; she changes an audience's **Unit** in its
form instead. See [Move a card on the kanban](editing-data.md#move-a-card-on-the-kanban).

## Save a layout

A _layout_ saves your columns, filter, sort, grouping and view under a name, so you can
come back to it.

1. Arrange the table the way you want it.
2. Click **Layouts**, then **Save this layout…**.
3. In **Layout name**, type a name and click **Save**.

   ![The Save this layout dialog with Layout name "Audiences by name" and the Save button.](images/browsing-data/11-save-layout.png)

   _Name the layout, then click **Save**._

4. Platform shows the statement that saves the layout. Click **Run**.

   ![The Save layout Audiences by name dialog, showing the INSERT statement and its values.](images/browsing-data/12-save-layout-review.png)

   _Saving a layout is a change like any other: Platform shows the statement first._

To use a saved layout:

1. Click **Layouts**. The number beside it, as in **Layouts (1)**, is how many of this
   table's layouts you can use: your own and those shared with you.
2. Click the layout's name.

![The Layouts menu with one layout, "Audiences by name", marked yours, with a remove icon.](images/browsing-data/13-layouts-menu.png)

_The **Layouts** menu. Your own layouts say "yours" and have a remove icon; a layout
someone shared with you says "shared with" and the group's name._

To remove one of your layouts, click the red bin icon beside it, then click **Run**.

## Share a view by its address

Everything you set on a table (search, filter, sort, grouping, view and columns) is kept
in the page's address. To share exactly what you see:

1. Copy the address from your browser's address bar.
2. Send it to a colleague.

When they open it, they see the same arrangement, but only the rows and columns _they_
may see. See [What you can see, and why](what-you-can-see.md).

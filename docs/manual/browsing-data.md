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
**Save layout**. **Export CSV**, at its end, saves the rows to a file; see
[Importing and exporting CSV](csv.md).

## Search

The **Search…** box looks for your words in every column you may search.

1. Click **Search…** above the grid.
2. Type a word. The grid updates as you type.
3. To see every row again, clear the box.

![The Audiences grid after typing "Quillon" in the search box: two rows match.](images/browsing-data/02-search.png)

_Searching for "Quillon" leaves the two Quillon Home Furnishings audiences._

## Filter rows

A filter keeps only the rows that meet your conditions. Conditions are kept in _groups_:

- Within a group, a row must meet **all** the conditions, or, if you switch on **Any one
  condition is enough**, at least one of them.
- A row must pass **every** group.

To add a filter:

1. Click **Filter**.
2. Click **Group of conditions**. A group appears with one condition in it.

   ![The filter panel with a new group: Name, is, and an empty value.](images/browsing-data/03-filter-new-group.png)

   _A new group starts with one condition on the first column._

3. In the first box, choose the column, for example **Unit**. A column that points at a row
   of another table, or that links a row to rows of another table, also offers the columns
   of those rows: **Advertiser › Title** asks about the advertiser's title rather than its
   key. See [filter by the rows a column reaches](#filter-by-the-rows-a-column-reaches).
4. In the second box, choose how to compare. The choices depend on the column: for
   **Unit** they are **is**, **is not**, **is empty**, **is not empty**, **is one of** and
   **is none of**; a text column such as **Name** also has **contains**, and a number
   column **is more than**.
5. In the third box, type the value, for example `weeks`. For **is one of** and **is none
   of**, separate the values with commas.

   ![The filter panel with one condition: Unit is weeks.](images/browsing-data/04-filter-menu.png)

   _One condition: **Unit** **is** `weeks`._

6. To add another condition to the same group, click **Condition**. To add a second
   group, click **Group of conditions** again.
7. Click outside the panel, or press **Escape**, to close it.

> **Note:** The filter applies as soon as you change it. Choosing a column, a way to
> compare or a row from a list leaves the panel open, so you can go on to the value;
> clicking outside it closes it.

While a filter is on, the button shows how many conditions it has, for example
**Filter (1)**.

![The Audiences grid filtered to one row, Bell Road appliance shoppers, with the Filter (1) button shaded.](images/browsing-data/05-filtered.png)

_With the filter on, one audience is left and the shaded button reads **Filter (1)**._

To remove a condition, click the **×** at the end of its line. To remove a whole group,
click the **×** at its top right. To remove the whole filter, click **Clear**.

### Filter by the rows a column reaches

A column that points at a row of another table — a key — or that links a row to rows of
another table can be filtered in two ways.

- **By the rows themselves.** Leave the column as it is, for example **Advertiser** or
  **Tags**, and choose the rows in the last box: it is a list of the rows you may read,
  searched by name as you type. A key takes one row; a link takes several.
- **By what those rows hold.** Choose a column of the related rows in the first box, for
  example **Tags › Title**. The second box then says how many of the rows must answer the
  condition: **has a row whose**, **has no row whose** or **has only rows whose** for a
  link, and **points at a row whose** or **points at no row whose** for a key. The third
  box says how to compare that column (**is**, **contains**, and so on) and the fourth
  holds the value.

So **Tags › Title** **has a row whose** **is** `sofa` keeps the audiences tagged `sofa`,
and **Advertiser › Title** **points at a row whose** **contains** `Quillon` keeps the
objectives of the Quillon advertisers. Only the columns of those rows that you may read
are offered.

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
2. Click **Save layout**.
3. In **Layout name**, type a name and click **Next**.

   ![The Save layout box with Layout name "Audiences by name" and the Next button.](images/browsing-data/11-save-layout.png)

   _Name the layout, then click **Next**._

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

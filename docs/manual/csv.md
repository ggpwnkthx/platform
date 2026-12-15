# Importing and exporting CSV

This chapter shows you how to download a table's rows as a CSV file, which opens in any
spreadsheet program, and how to add rows to a table from a CSV file.

The examples use alice and the **Markets** table in the **Places** schema.

![The toolbar of the Markets table, with its controls and the CSV button.](images/csv/01-csv-buttons.png)

_Exporting and importing are in the **CSV** menu of the toolbar above the rows._

## Export rows

1. Open the table, and search, filter and sort it until it shows the rows you want.
2. Click **CSV**, then **Export the rows in view**.

Your browser downloads a file named after the table, for example
`places.markets.csv`. It holds:

- the rows that match your current search and filter, in the current order;
- the columns the list shows, in the order it shows them, with the columns' database
  names (such as `advertiser_id`) as headings.

The file holds every matching row, however many there are, not only the rows the list has
read. Platform reads the rows from the database in batches and writes each batch to the
file, so a long export takes a while. A notice shows how many rows have been read and has
a **Stop** button.

In Chrome and Edge you choose where to save the file first, and the rows are written
straight to it. Other browsers hold the whole file in memory until it is complete, so a
very long export may fail there.

An export that can't finish writes nothing to the file, so you never get a file that looks
complete and isn't. The notice says what ended it and how many rows had been read:

- **The statement ran too long.** Each batch has the site's time limit for one statement.
  On a large table, sorting or filtering by a column with no index can exceed it. Sort by
  an indexed column or narrow the filter.
- **The session ended.** A session lasts a set time (15 minutes unless your site says
  otherwise) and ends when your sign-in does. An export that needs longer can't finish in
  the browser. Narrow the filter to export fewer rows at a time, or use `psql`'s `\copy`.
- **The session waited too long between batches.** This happens when the browser puts the
  tab to sleep. Keep the tab in front and start again.
- **The rows are too wide.** One batch was larger than the page can hold. Export fewer
  columns, or use `psql`'s `\copy`.
- **The disk is full, or the browser ran out of memory.**

Columns that point at other rows, like a market's advertiser, hold that row's ID in the
file, not its name.

## Import rows

**Import rows from a file…** adds one new row for each line of the file. It doesn't
change existing rows. You only see it if you may add rows to the table.

Prepare the file first:

- The first line holds the column headings, written as the columns' database names. The
  easiest way to get them right is to export the table first and start from that file.
- Columns you can't write, and headings that match no column, are left out. Platform
  tells you which.
- An empty cell is left out of the row, so the column gets its usual starting value.
- A file can have at most 1,000 rows. For a larger file, Platform tells you to load it
  with psql's `\copy` instead.

To import:

1. Click **CSV**, then **Import rows from a file…**, and choose the file.
2. Platform shows what the file holds before anything is written: which of its columns
   are written to which columns of the table, which are left out and why, and the first
   rows as they will be written. The file of this example names a `region` column that
   the table doesn't have, so that column is marked **left out**.
3. Click **Add the rows**. Platform shows one `INSERT` statement for each line — the first
   five of them, and a button that shows the rest. The dialog's title says how many rows
   it adds and the file's name.

   ![The Add 1 rows from markets-to-add.csv dialog, with one INSERT of the title Quillon Home Furnishings - Tucson.](images/csv/02-import-review.png)

4. Click **Add the rows** to run them.

All the rows are added together, or none are. If the database refuses one row, it refuses
the whole file, and the dialog says which row of the file it was. In this example, the file
gave no advertiser, so the new market would belong to no tenant, and the row policy refuses
it:

![The import dialog with a red message: new row violates row-level security policy for table "markets" (42501).](images/csv/03-import-refused.png)

_Without an advertiser, the market belongs to none of alice's tenants, so the database
refuses the import._

Click **Cancel**, fix the file, and import it again. Here, the advertiser's ID is copied
from the exported file:

![The Add 2 rows from markets-to-add.csv dialog, with an INSERT of title and advertiser_id for each row.](images/csv/04-import-with-advertiser.png)

_With an `advertiser_id` column, each row names its advertiser (the IDs are covered)._

![The Markets grid with the two imported markets, Quillon Home Furnishings - Mesa and Quillon Home Furnishings - Tucson, at the top.](images/csv/05-imported.png)

_After **Run**, the two new markets are at the top of the grid._

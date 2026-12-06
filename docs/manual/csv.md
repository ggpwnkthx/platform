# Importing and exporting CSV

This chapter shows you how to download a table's rows as a CSV file, which opens in any
spreadsheet program, and how to add rows to a table from a CSV file.

The examples use alice and the **Markets** table in the **Places** schema.

![The toolbar of the Markets table, with the Export CSV and Import CSV buttons.](images/csv/01-csv-buttons.png)

_The **Export CSV** and **Import CSV** buttons are in the toolbar above the rows._

## Export rows

1. Open the table, and search, filter and sort it until it shows the rows you want.
2. Click **Export CSV**.

Your browser downloads a file named after the table, for example
`places.markets.csv`. It holds:

- the rows that match your current search and filter, in the current order;
- every column you may read, including hidden ones, with the columns' database names
  (such as `advertiser_id`) as headings.

A file holds at most 10,000 rows. If more rows match, nothing is downloaded and the page
says so: narrow the search or filter, or export the whole table with `psql`'s `\copy`.

Columns that point at other rows, like a market's advertiser, hold that row's ID in the
file, not its name.

## Import rows

**Import CSV** adds one new row for each line of the file. It doesn't change existing
rows. You only see the button if you may add rows to the table.

Prepare the file first:

- The first line holds the column headings, written as the columns' database names. The
  easiest way to get them right is to export the table first and start from that file.
- Columns you can't write, and headings that match no column, are left out. Platform
  tells you which.
- An empty cell is left out of the row, so the column gets its usual starting value.
- A file can have at most 1,000 rows. For a larger file, Platform tells you to load it
  with psql's `\copy` instead.

To import:

1. Click **Import CSV** and choose the file.
2. Platform shows one `INSERT` statement for each line. The dialog's title says how many
   rows it adds, the file's name, and any headings it left out.

   ![The Add 1 rows from markets-to-add.csv (left out: region) dialog, with one INSERT of the title Quillon Home Furnishings - Tucson.](images/csv/02-import-review.png)

   _The file named a `region` column that the table doesn't have, so the title says
   **(left out: region)**._

3. Click **Run**.

All the rows are added together, or none are. If the database refuses one row, it refuses
the whole file. In this example, the file gave no advertiser, so the new market would
belong to no tenant, and the row policy refuses it:

![The import dialog with a red message: new row violates row-level security policy for table "markets" (42501).](images/csv/03-import-refused.png)

_Without an advertiser, the market belongs to none of alice's tenants, so the database
refuses the import._

Click **Cancel**, fix the file, and import it again. Here, the advertiser's ID is copied
from the exported file:

![The Add 2 rows from markets-to-add.csv dialog, with an INSERT of title and advertiser_id for each row.](images/csv/04-import-with-advertiser.png)

_With an `advertiser_id` column, each row names its advertiser (the IDs are covered)._

![The Markets grid with the two imported markets, Quillon Home Furnishings - Mesa and Quillon Home Furnishings - Tucson, at the top.](images/csv/05-imported.png)

_After **Run**, the two new markets are at the top of the grid._

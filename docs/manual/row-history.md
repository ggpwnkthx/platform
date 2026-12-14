# Row history

Most tables keep every earlier version of their rows. This chapter shows you how to see
what changed in a row, and how to put an earlier version back.

The examples use alice and the objective "Quillon Furnishings Phoenix spring", which has been
changed twice since it was made.

## See a row's history

1. Open the **Objectives** table and click the open icon at the start of the row (two
   small arrows pointing outwards).
2. Look at **Versions** in the column on the right, below **What stands on it**.

![The row page of "Quillon Furnishings Phoenix spring", with its form on the left and Versions on the right.](images/row-history/01-row-page.png)

_The row form on the left, and its history under **Versions** on the right._

The newest version is at the top, with its badge in colour and marked **now**. Under each
version, Platform lists the columns that changed, with the old value in grey and the new
value after the arrow.

![The Versions list: version 3 (now) and version 2, each with the notes, budget and impressions owed it changed, then version 1, the row as it was made.](images/row-history/02-versions.png)

_Version 3 raised the impressions owed from 2,600,000 to 3,000,000; version 2 raised them
from 2,000,000. Each also changed **Notes** and **Budget**. Version 1 is "The row as it was
made." The times each version began and ended, and who made the newest one, are covered
in grey._

Each version also says who made the change and between which dates it was current. In
this demo, the earlier versions were made by the installer, which shows as **postgres**.

A few things to know:

- You only see the history of rows you may see now, and only the columns you may read
  now. If you can't read a column, its changes aren't listed. If a change touched only
  columns you can't read, the version says "No column you may read changed."
- If a table doesn't keep history, **Versions** says "This table does not keep the
  versions of its rows."

## Put back an earlier version

Putting back a version doesn't undo anything by itself: it copies that version's values
into the form, and you save them as a new change.

1. Under the version you want, click **Put back version** and its number, for example
   **Put back version 1**. The form fields change to that version's values.

   ![The row form after Put back version 1: Impressions owed is back to 2000000 and Budget to 25000.](images/row-history/03-put-back.png)

   _After **Put back version 1**, **Impressions owed** is back to 2,000,000 and **Budget** to
   25,000 in the form. Nothing is saved yet._

2. Check the form. You can still change any field.
3. Click **Save this row…** at the bottom of the form. The **Save this row** dialog says
   what will change; **Show the SQL** opens the statement that sets every column whose
   value in the form differs from the row as it is now.

   ![The Save this row dialog with an UPDATE that sets cpm, impressions_owed, budget and notes.](images/row-history/04-put-back-review.png)

   _Putting back version 1 sets four columns at once. **CPM** is among them only because
   version 1 writes it as 12.5 rather than 12.50: the price is the same._

4. Click **Run**.

The row now has a new version, version 4, with version 1's values. The versions in
between stay in the history, so you can put them back too.

![The Versions list after the change: version 4 (now) at the top, then versions 3 and 2, each with a Put back button.](images/row-history/05-new-version.png)

_Version 4 is the put-back version: it changed the notes, budget and impressions owed back.
Version 3 is still listed, with **Put back version 3**, so the change can be reversed the
same way. Version 1 is further down. Who made version 4, and when, is covered in grey._

**Put back version** buttons only appear if you may change the row.

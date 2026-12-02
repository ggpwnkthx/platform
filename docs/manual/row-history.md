# Row history

Most tables keep every earlier version of their rows. This chapter shows you how to see
what changed in a row, and how to put an earlier version back.

The examples use alice and the objective "Mor Furniture Phoenix spring", which has been
changed twice since it was made.

## See a row's history

1. Open the table and click the open icon at the start of the row.
2. Look at **Versions** in the column on the right.

![The row page of "Mor Furniture Phoenix spring", with its form on the left and Versions on the right.](images/row-history/01-row-page.png)

*The row form on the left, and its history under **Versions** on the right.*

The newest version is at the top, marked **now**. Under each version, Platform lists the
columns that changed, with the old value in grey and the new value after the arrow.

![The Versions list: version 3 (now), version 2 and version 1, each with what changed.](images/row-history/02-versions.png)

*Version 3 raised the impressions owed from 2,600,000 to 3,000,000; version 2 raised them
from 2,000,000. Version 1 is "The row as it was made." The times each version began and
ended are covered in grey.*

Each version also says who made the change and between which dates it was current. In
this demo, the earlier versions were made by the installer, which shows as **postgres**.

A few things to know:

- You only see the history of rows you may see now, and only the columns you may read
  now. If you can't read a column, its changes aren't listed: the history shows "No
  column you may read changed."
- If a table doesn't keep history, **Versions** says "This table does not keep the
  versions of its rows."

## Put back an earlier version

Putting back a version doesn't undo anything by itself: it copies that version's values
into the form, and you save them as a new change.

1. Under the version you want, click **Put back version** and its number, for example
   **Put back version 1**. The form fields change to that version's values.

   ![The row form after Put back version 1: Impressions owed is back to 2000000.](images/row-history/03-put-back.png)

   *After **Put back version 1**, **Impressions owed** is back to 2,000,000 in the form.
   Nothing is saved yet.*

2. Check the form. You can still change any field.
3. Click **Review the changes**. The statement sets every column that differs from the
   row as it is now.

   ![The Save this row dialog with an UPDATE that sets cpm, impressions_owed, budget and notes.](images/row-history/04-put-back-review.png)

   *Putting back version 1 changes four columns at once.*

4. Click **Run**.

The row now has a new version, version 4, with version 1's values. The versions in
between stay in the history, so you can put them back too.

![The Versions list after the change: version 4 (now) at the top, then versions 3, 2 and 1.](images/row-history/05-new-version.png)

*Version 4 is the put-back version. Version 3 is still listed, so the change can be
reversed the same way.*

**Put back version** buttons only appear if you may change the row.

# Editing data

This chapter shows you how to change rows: in the grid, in the row form, by adding new
rows, and by removing rows. Every change works the same way:

1. You make the change on screen. Nothing is saved yet.
2. Platform says what will change, in words, and shows the statement (SQL) it will run,
   with its values listed underneath, when you click **Show the SQL**.
3. You click **Save**. The database checks the change and either saves all of it or
   refuses all of it. (A change to the model or to permissions has no words to say it
   with: it shows its statements at once, and its button says **Run**.)

You only see the controls for changes you're allowed to make. If you can read a table but
not change it, its cells and form fields can't be edited, there is no **New row** button,
and there is no empty row at the end of the grid.

If you would rather not confirm every change, [your
settings](getting-started.md#your-settings) can save each change as you make it; see
[Saving as you go](#saving-as-you-go).

## Change a cell in the grid

The examples use alice and the **Contracts** table.

1. Click the cell you want to change. It opens for editing, with what it holds selected.
2. Type the new value.

   ![A Notes cell of the Contracts grid being edited, with the new text typed in.](images/editing-data/01-edit-cell.png)

   _Editing the **Notes** cell of the first contract._

3. Press **Enter** to keep the change, or **Escape** to leave the cell as it was.

The changed cell turns yellow, and a bar at the bottom of the page says how many rows
are changed and not yet written, and what each change is. You can change more cells, in
the same row or in other rows, before you save.

![The changed cell highlighted in yellow, and the bar "One row is changed and not yet written" with its buttons.](images/editing-data/02-staged-change.png)

_The changed cell is yellow. The bar at the bottom says what was changed, and offers
**Discard the changes** and **Save changes…**._

A cell you may not write is only selected when you click it; a double-click, or **Enter**,
opens the row's own page instead. The grid writes text, numbers, dates, times, yes/no
values, a value from a fixed list, the row a key points at (looked for by name), a JSON
document and a list of words. A column that is not written in the grid has a small lock
in its heading, which says why: the database computes it, the platform keeps it, its
owner made it read-only, it is the rows of a link table, or you may not change it.

### Paste, copy, fill and take back

- _Paste:_ click a cell and press **Ctrl+V** (**Command+V**). A block copied from a
  spreadsheet, with several rows and columns, is spread over the cells it covers; past
  the last row it makes new rows.
- _Copy:_ press **Ctrl+C** (**Command+C**) to copy the cell, or the cells chosen with
  **Shift** and a click or an arrow key. The bar under the grid says how many cells are
  chosen and what the numbers among them come to.
- _Delete:_ empties the cells chosen, where they may be written.
- _Fill:_ click a cell, then drag the small square at its bottom right corner down over
  other cells in the same column. They take the first cell's value.
- _Take back:_ **Ctrl+Z** takes the last change back and **Ctrl+Y** makes it again. A
  single change can also be put back from the bar at the bottom.

Pasted, filled and emptied values are changes like any other: they turn yellow and wait
for you to save them.

## Save the changes

1. In the bar at the bottom, click **Save changes…**. To throw your changes away
   instead, click **Discard the changes**, or the cross beside one change to put that
   one back.
2. Read the dialog. It says in words what will change, and that it runs as you, in one
   transaction. **Show the SQL** opens the statements, each followed by its values: `$1`
   is the first value, `$2` the second, and so on.

   ![The Write the changed rows dialog: what it does in words, and an UPDATE statement for campaigns.contracts with its three values.](images/editing-data/03-review-statements.png)

   _One changed row is one `UPDATE` statement. `$1` is the new text; `$2` is the row's ID
   (covered here) and `$3` is the version of the row you started from._

3. Click **Save**, or **Cancel** to go back without saving.

When the change has been saved, a short message such as "Write the changed rows: done."
appears at the bottom right, and the grid shows the new value.

![The Contracts grid after the change was saved, showing the new Notes text and no yellow bar.](images/editing-data/04-written.png)

_After **Save**, the new note is saved and the bar is gone. The rows may come back in a
different order._

Every change is guarded by the version of the row you saw. If someone else changed or
removed the row since you read it, nothing is saved and the dialog says: "No row was
changed: it is gone, it was changed since it was read, or a policy holds it. (P0002)" Close
the dialog, reload the page to read the row again, and make your change again.

Changes you have not saved wait with the table you made them in. You can open another
table and come back: the table with unsaved changes is marked in the pane at the left.

## Change a row in its form

The row form shows every column of one row that you may read, with the history of the
row beside it. The examples use alice and the **Objectives** table.

1. In the grid, click **Open** at the start of the row. In the gallery or kanban, click
   the card's name.
2. Change the fields you want.

   ![The row form of the objective "Quillon Furnishings Portland trail", with its fields on the left and its details and versions on the right.](images/editing-data/07-row-form.png)

   _The row form of an objective. The column on the right holds a card with the row's id
   and who made and changed it (covered in the picture), the rows that point at it
   (**What stands on it**) and its **Versions** (see [Row history](row-history.md))._

3. Click **Save this row…**. The button stays greyed out until you change something.
4. Check what it says, and click **Save**.

   ![The Save this row dialog with what it does in words, and an UPDATE that sets the objective's name.](images/editing-data/08-row-form-review.png)

   _Only the field you changed is in the statement._

To go back to the grid without saving, click **Back to the rows**.

Fields you may read but not change are shown greyed out. Fields with a short explanation
under their name, like **CPM** or **Budget**, carry that note from the database. Some
fields are worked out by the database when you run the change: in this example, a new
**CPM** or new **Impressions owed** works out a new **Budget**, and a new **Budget** works
out new **Impressions owed**.

## Add a new row

In the grid, type in the empty row at the end: it becomes a new row, and waits with your
other changes to be saved.

For a row with more to fill in, open the table and click **New row** at the top right.
(If there is no **New row** button, you aren't allowed to add rows to this table.)

1. Fill in the fields. A red asterisk (\*) marks a field that must be filled in.
2. Click **Make this row…**, check what it says, and click **Make the row**.

Platform goes back to the grid, where the new row is at the top.

### Pick related rows

Some fields point at rows of other tables: an objective's **Contract** and
**Advertiser**, or a contract's **Tenants**. These fields are pickers.

1. Click the field. It lists the rows you may pick from.
2. Type part of a name to narrow the list. The **Tenants** picker also searches the
   tenant's group name, which helps tell apart two tenants with similar names.
3. Click a row to pick it. A field like **Tenants** takes several rows; press **Escape**
   to close its list when you're done.

![The New row of Contracts form with the Tenants picker open, listing Northwind and Northwind West.](images/editing-data/09-new-row-picker.png)

_Adding a contract: alice can give it to **Northwind**, the tenant she belongs to, or to
its sub-tenant **Northwind West**._

When you click **Make this row…**, the statement adds the row and its links to other
rows together, in one statement.

![The Make this row dialog with one statement that inserts the contract and its tenant link.](images/editing-data/10-new-row-review.png)

_The contract and its tenant are added by one statement. Long statements continue to the
right; scroll the statement sideways to read the rest._

![The Contracts grid with the new contract NW-2026-099 Winter at the top.](images/editing-data/11-new-row-written.png)

_The new contract is at the top of the grid._

## When the database refuses a change

The database checks every change when it runs. If the change breaks one of its rules,
nothing is saved, and the dialog stays open with the reason in red. The code in
brackets (for example `23514`) identifies the kind of problem, which helps if you ask an
administrator.

For example, in the Campaigns demo every contract must belong to at least one tenant. A
contract added without one is refused:

![The Make this row dialog with a red message: "A contract needs at least one tenant: link one before saving. (23514)".](images/editing-data/12-refused.png)

_The contract "Orphan" has no tenant, so the database refuses it when you click **Make the
row**._

To fix it, click **Cancel**, correct the form (here, pick a tenant), and save it again.

In the grid, a change the database refuses stays where it is, and the row it was made to
is outlined in red; the bar at the bottom says what the database said. Change the cell,
or put it back, and try again.

Other refusals you may see:

| Message                                                  | What it means                                                                                                                       |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| "permission denied for table …" (`42501`)                | You aren't allowed to make this change.                                                                                             |
| "new row violates row-level security policy …" (`42501`) | The row would belong to a tenant that isn't yours (one you don't belong to, and that isn't under one you belong to), or names none. |
| "No row was changed: …" (`P0002`)                        | The row was changed or removed since you read it. Reload and try again.                                                             |

## Edit a JSON field

Some columns hold a JSON document instead of a single value, for example an audience's
**Data filter**. In the grid, the site may show these in plain words (such as
"visit_count is at least 2"); click the cell to edit the document in a box of its own.
In the row form, they appear in a JSON editor.

![An audience's row form, with the Data filter field showing a JSON document.](images/editing-data/13-json-field.png)

_The **Data filter** field of an audience holds a JSON document._

1. Open the row.
2. Click in the JSON field and edit the document.
3. Click outside the field. Platform tidies the layout of the JSON. If the text isn't
   valid JSON, the field turns red and says **Not JSON** under it.
4. Click **Save this row…** and **Save** as usual.

## Remove rows

To remove one row, open it and click **Remove** at the bottom left of its form.

To remove several rows from the grid:

1. Tick the check box at the start of each row. A bar at the bottom says how many are
   chosen.

   ![The Contracts grid with one row ticked and the bar "1 chosen" with Forget the choice and Remove them.](images/editing-data/05-chosen-rows.png)

   _One contract is chosen. **Forget the choice** unticks it; **Remove them** removes it._

2. Click **Remove them**.
3. Check what it says and the statements. The **Remove the rows** button is red instead of
   its usual colour, because removing rows can't be undone from this dialog.

   ![The Remove 1 rows dialog with a DELETE statement and a red Remove the rows button.](images/editing-data/06-remove-review.png)

   _Removing a row is a `DELETE` statement, guarded by the version you saw._

4. Click **Remove the rows**, or **Cancel** to keep the rows.

## Move a card on the kanban

On the kanban, moving a card to another stack changes the column the stacks are grouped
by. The example uses alice and **Contract contacts**, grouped by **Duty**.

1. Click **Move** on the card.
2. Click the stack to move it to.

   ![The Contract contacts kanban by Duty, with the Move menu of a card open, offering designer and project manager.](images/editing-data/14-kanban-move.png)

   _The **Move** menu lists the other stacks._

3. Check what it says and click **Save**.

   ![The Move to designer dialog with an UPDATE that sets duty to designer.](images/editing-data/15-kanban-move-review.png)

   _Moving the card to **designer** is an `UPDATE` of its **Duty**._

The **Move** button only appears where you may change every column of the table. Where
you may change only some of them, change the row in its form instead.

## Saving as you go

By default a change waits until you save it. In [your
settings](getting-started.md#your-settings), under **Saving**, you can choose **Save as I
go** instead: a change made in a grid is written as soon as you finish the cell, as a
spreadsheet writes it. A message says what was saved and offers **Take back**, which
undoes it, and **Show the SQL**, which shows the statement that ran. **Ctrl+Z** takes
back the last change as well.

If the database refuses a change made this way, the message says so, and the change
stays as an unsaved change in the bar at the bottom, so that you can correct it or
discard it. Removing rows is still shown to you before it runs, either way.

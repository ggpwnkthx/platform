# The SQL page

The **SQL** page is for people who write SQL. You type a script, and Platform runs it on
the database as you, with exactly the rights you have everywhere else in Platform.

The examples use bob, a Contoso planner, and carol, a Northwind West viewer.

## Open the SQL page

Click **SQL** in the header. The page has an editor, three buttons (**Run**, **Explain**
and **Explain and measure**), and room for the results underneath.

![The SQL page as bob, with the editor holding "SELECT current_user, now();" and the Run, Explain and Explain and measure buttons.](images/sql/01-sql-page.png)

*The SQL page opens with a short example statement in the editor.*

The editor colours SQL as you type and suggests the names of tables and columns you may
reach. Press **Enter** or **Tab** to accept a suggestion, or **Escape** to close the list.

![The editor with "SELECT title FROM campaigns.adv" typed and the suggestion "advertisers" below it.](images/sql/02-completion.png)

*Typing `campaigns.adv` suggests the **advertisers** table.*

## Run a script

1. Type one or more statements in the editor, separated by semicolons.
2. Click **Run**, or press **Ctrl+Enter** (**Command+Enter** on a Mac).

The whole script runs as one transaction: if any statement fails, none of the script's
changes are kept.

Each statement's result appears underneath, with the kind of statement (such as
**SELECT**) and how many rows it returned or changed. Rows appear in the same kind of
grid as table rows, with **Search…**, **Filter**, **Columns**, **Group by…** and
**Export CSV**. These controls work on the rows already returned; they don't run the
query again.

![Two results as bob: three advertiser titles, and a count of 1 tenant.](images/sql/03-results.png)

*Bob's script has two statements, so there are two results. The row policies apply here
too: bob sees only Contoso's three advertisers and one tenant.*

Notices and warnings from the database appear above a statement's rows.

## See the query plan

- **Explain** shows how the database plans to run the statement, without running it.
- **Explain and measure** runs the statement, shows the plan with the time each step
  took, and then undoes the statement, so nothing it changes is kept.

Both take one statement.

![The plan of a SELECT on campaigns.advertisers: a Seq Scan with a filter that includes reader_tenants.](images/sql/04-explain.png)

*The plan shows the row policy at work: the filter includes `reader_tenants`, the
function that decides which tenants bob may see.*

## When a statement is refused

Your rights on the SQL page are the same as everywhere else. If a statement asks for
something you may not read or change, the database refuses it and the page shows why in
red, with the error code.

![The SQL page as carol, with "SELECT name, cpm FROM campaigns.objectives" refused: "permission denied for table objectives (42501)".](images/sql/05-refused.png)

*Carol may not read the **cpm** column, so her query is refused with `42501`.*

# The SQL page

The **SQL** page is for people who write SQL. You type a script, and Platform runs it on
the database as you, with exactly the rights you have everywhere else in Platform.

The examples use bob, a Contoso planner, and carol, a Northwind West viewer.

## Open the SQL page

Click **SQL** in the menu under your name. The page has an editor, three buttons (**Run**,
**Explain** and **Explain and measure**), and room for the results underneath.

![The SQL page as bob, with the editor holding "SELECT current_user, now();" and the Run, Explain and Explain and measure buttons.](images/sql/01-sql-page.png)

_The SQL page opens with a short example statement in the editor._

The editor colours SQL as you type and suggests the names of tables and columns you may
reach. Press **Enter** or **Tab** to accept a suggestion, or **Escape** to close the list.

![The editor with "SELECT title FROM campaigns.adv" typed and the suggestion "advertisers" below it.](images/sql/02-completion.png)

_Typing `campaigns.adv` suggests the **advertisers** table._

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

A result holds 5,000 rows at most, or the number in
[your settings](getting-started.md#your-settings). When a query returns more, Platform
shows the first rows and says so, and the controls work on those rows alone. The statement
was not read to the end, so it is undone and nothing it changed is kept. To get every row,
click **Export every row as CSV**, or add a `LIMIT` or a narrower `WHERE`.

![Two results as bob: three advertiser titles, and a count of 1 tenant.](images/sql/03-results.png)

_Bob's script has two statements, so there are two results. The row policies apply here
too: bob sees only Contoso's three advertisers and one tenant._

Notices and warnings from the database appear above a statement's rows.

## See the query plan

- **Explain** shows how the database plans to run the statement, without running it.
- **Explain and measure** runs the statement, shows the plan with the time each step
  took, and then undoes the statement, so nothing it changes is kept.

Both take one statement.

![The plan of a SELECT on campaigns.advertisers: a Seq Scan whose filter checks tenant_id against a subplan, a Function Scan on reader_tenants.](images/sql/04-explain.png)

_The plan shows the row policy at work: the filter checks each row's tenant against
`reader_tenants`, the function that decides which tenants bob may see._

## When a statement is refused

Your rights on the SQL page are the same as everywhere else. If a statement asks for
something you may not read or change, the database refuses it and the page shows why in
red, with the error code.

![The SQL page as carol, with "SELECT name, cpm FROM campaigns.objectives" refused: "permission denied for table objectives (42501)".](images/sql/05-refused.png)

_Carol may not read the `cpm` column, so her query is refused with `42501`._

## Use psql instead

If your administrator lets you connect with `psql`, you can run SQL from a terminal as
well. You sign in through the same sign-in pages as the site, and psql connects as you,
with the same rights as on the SQL page.

You need psql from PostgreSQL 18 or later, built with OAuth support. Your administrator
gives you the connection settings: the server, the database, your email address as the
user name, and two sign-in settings, `oauth_issuer` (the address of the sign-in pages) and
`oauth_client_id=platform-psql`. For example:

```bash
psql "host=db.example.com dbname=platform user=bob@example.com oauth_issuer=https://sign-in.example.com oauth_client_id=platform-psql"
```

1. Run psql. It prints an address and a code, such as `BDFG-HJKL`, and waits.
2. Open the address in your browser. The **Connect a terminal** page asks for the
   **Code**.

   ![The Connect a terminal page in the Campaigns look: "Enter the code your terminal printed, then sign in.", a Code field (hidden here) and a Continue button.](images/sign-in/06-device.png)

   _The code is hidden in this picture. On your screen it is the one psql printed._

3. Type the code psql printed (or check it, if the field already holds it) and click
   **Continue**. Capitals and the dash don't matter.
4. Sign in the usual way, as you do on the site.
5. The page says **psql is signed in**. Go back to your terminal: psql is connected.

   ![The page "psql is signed in": "Go back to your terminal: it connects as you. You can close this page."](images/sign-in/07-device-done.png)

   _You can close this page._

The code lasts five minutes. If the page says **That code is wrong or has expired. Ask the
terminal for a new one.**, check what you typed, or run psql again for a new code.

Unlike the SQL page, psql runs each statement on its own unless you start a transaction
with `BEGIN`.

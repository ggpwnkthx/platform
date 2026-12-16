# Getting started

This chapter shows you how to sign in, find your way around the page, and jump straight
to any table with the **Find…** palette.

Each site built on Platform brings its own name, logo, colours, fonts and words. The
pictures in this manual show the Campaigns example site: its **Campaigns** mark, orange
buttons and highlights, and its own words on the sign-in pages. Your organization's
Platform may look different, but the buttons and steps are the same.

## Sign in

Platform signs you in on a sign-in page of its own. Your organization chooses the ways
you can sign in there: with an email address and a password, through your organization's
own sign-in (for example your company account), or both.

1. Open the Platform address your administrator gave you. The **Sign in** card appears. At
   its top right is a button that turns the page from light to dark, as everywhere else.
2. Click **Sign in with your organization**.

   ![The published site's Sign in card: the Campaigns mark, the heading Sign in and an orange Sign in with your organization button.](images/sign-in/01-site.png)

   _The **Sign in** card of the published site._

3. If there is more than one way to sign in, the sign-in page asks which one you use.
   Click it, for example **Continue with Email**. If there is only one way, this step is
   skipped.

   ![The sign-in page headed Sign in to Campaigns, with the site's tagline, the buttons Continue with Email and Continue with Example SSO, and the site's note and footer under the card.](images/sign-in/02-choose.png)

   _Two ways to sign in to Campaigns: an email address with a password, or the
   organization's own sign-in, here called **Example SSO**. Which buttons you see depends
   on how your organization set Platform up._

4. Sign in the way you chose:
   - With **Email**: type your **Email address** and **Password**, and click **Sign in**.
     The eye at the end of the **Password** box shows what you typed.
   - Through your organization: your organization's own sign-in page opens. Sign in there
     as you usually do.

   ![The password form: Email address filled in with alice@example.com, an empty Password box with an eye button, the Sign in button and the link Use another way to sign in.](images/sign-in/03-password.png)

   _The password form. **Use another way to sign in** takes you back to the choice of
   ways._

5. Platform opens straight away; you aren't asked to allow anything first. It opens on the
   page you were going to, or, if you opened Platform's own address, on the first table you
   may read.

A sign-in lasts for a time your administrator sets. The browser keeps it in the tab you
signed in on, so a page loaded again in that tab finds you signed in; a new tab, or a new
window, asks again. When the time runs out, Platform signs you in again by itself, without
asking you anything, as long as your sign-in service can renew your sign-in. If it cannot,
Platform goes back to the **Sign in** card and says **Your sign-in expired. Sign in again
to continue.**

### When the sign-in doesn't go through

**The password is wrong.** The form comes back with **That email address and password do
not match an account.** It says the same whether the address or the password is wrong, so
check both and try again. The sign-in page can't reset a forgotten password: ask your
administrator.

![The password form again, with a red message under the Password box: That email address and password do not match an account.](images/sign-in/04-wrong-password.png)

_A wrong password. The email address stays filled in._

**Too many failed attempts.** Every failed password sign-in is counted and recorded, with
the network address it came from. After 20 failed attempts from one network address within
15 minutes, or 10 at one account from that address, the sign-in page stops checking passwords
and says **Too many failed attempts.**, with how many minutes to wait. Wait that long, then
try again. Signing in successfully doesn't clear the failed attempts already counted.
People who share a network address, such as an office, share its count. Guesses at your
account from somewhere else are counted against that address, not against you, so they do not
keep you out. If you are kept out and don't know why, tell your administrator.

**The sign-in has expired.** A sign-in page left too long before you finish, or opened
again from an old link (a bookmark, or your browser's history), can't be finished. The page
says **The sign-in did not go through** and **This sign-in has expired. Start again.**
Click the site's name in the sentence under it (here **Campaigns**) and sign in again.

![The sign-in page headed The sign-in did not go through, with the message This sign-in has expired. Start again., a link back to Campaigns and the code 400 Bad Request to quote.](images/sign-in/05-expired.png)

_An expired sign-in. If it keeps happening, give whoever helps you the code at the end,
here **400 Bad Request**._

Any other problem on the sign-in page is shown the same way, under **The sign-in did not
go through**, with its own message and code.

### The development version

The pictures in the rest of this manual were taken in the development version, where
PostgreSQL runs inside the page and there is no sign-in page. Its **Sign in** card says
**PostgreSQL runs inside this page, with the site installed. Choose who to be.** and lists
the demo people, each with the groups they are in. Click a person to become them.

The first time the page is opened it takes a moment to start PostgreSQL and install the
site. The card says what it is doing while it does — **Starting PostgreSQL in this page**,
then **Installing the platform and the site** — and lists the people when it is done.

![The development version's Sign in card: the Campaigns mark, the note PostgreSQL runs inside this page, with the site installed. Choose who to be., and a button for each of the four demo people with the groups they are in.](images/getting-started/01-sign-in.png)

_The development version's **Sign in** card lists the demo people instead of sending you
to a sign-in page. The person you choose is kept in the tab, so loading the page again
finds you as them._

## Find your way around

After you sign in, Platform opens on a table: the first one you may read, unless you have
chosen another page to start on (see [Your settings](#your-settings)).

![Alice's first page: the Audience types table in the Audiences schema, with the header (the Campaigns mark, Data highlighted, Workflow, Dashboards, Find… and alice@example.com), the pane and the rows under the toolbar.](images/getting-started/02-layout.png)

_Alice's first page after signing in: the **Audience types** table, the first she may
read, with the header at the top, the pane on the left and the rows on the right._

The page has three parts:

- The header, along the top. On the left are the site's name and logo (here
  **Campaigns**) and the three sections, **Data**, **Workflow** and **Dashboards**. On
  the right are the **Find…** button, the button that turns the page from light to dark,
  and your own name. **SQL**, **Admin** and **Settings** are in the menu under your name.
- The pane, on the left. In **Data** it starts with the **Schema** picker, then lists the
  schema's **Tables** and, under them, its **Views**. The table or view you have open is
  highlighted. **Workflow** has no pane: it fills the page. In **Dashboards** the pane
  lists the dashboards you may see.
- The page, which fills the rest: the toolbar over the rows. It has no title of its own,
  because the pane already says which table or view you have open, and the rows get the
  room instead.

### The sections

| Section        | What it holds                                                                                                                                                                                                              |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Data**       | The tables you may read, and the views over them. This is where you spend most of your time. It is in the header.                                                                                                          |
| **Workflow**   | What the database does by itself, and how its tables, views and functions depend on each other. See [The workflow page](workflows.md). It is in the header, beside **Data**.                                               |
| **Dashboards** | The pages people build out of the tables they may read, and share. See [Dashboards](dashboards.md). It is in the header, beside **Workflow**.                                                                              |
| **SQL**        | A page for typing and running SQL yourself. See [The SQL page](sql.md). It is in the menu under your name.                                                                                                                 |
| **Admin**      | Information about the database: who is connected, the roles, the schemas and how they are built. What you can do there depends on your rights. See [Administration](administration.md). It is in the menu under your name. |

**Data**, **Workflow** and **Dashboards** are highlighted in the header while you are in
them.

### Choose a schema

Tables are grouped into _schemas_, a bit like folders. In the Campaigns demo they are
**Campaigns**, **Audiences**, **Measurement** and **Places**, plus **Platform**, which
holds Platform's own tables.

1. In the pane, click the **Schema** picker, at the top.
2. Click a schema. Platform opens its first table, or its first view if you had a view
   open.

![The Schema picker open in the pane, listing Audiences, Campaigns, Measurement, Places and Platform.](images/getting-started/03-schema-picker.png)

_The **Schema** picker lists only the schemas where you may read something. Alice starts
in **Audiences**; choosing **Campaigns** opens its first table, **Advertisers**._

### Find the link tables

Some tables only connect rows of two other tables, for example which tenants a contract
belongs to. Platform folds these away under **Link tables** at the bottom of the
**Tables** list. You usually change them from the row form instead (see
[Pick related rows](editing-data.md#pick-related-rows)).

1. Click **Link tables** in the pane.
2. Click a link table to open it.

![The pane with Link tables unfolded, showing Contract tenants and Objective tenants under it.](images/getting-started/04-link-tables.png)

_With **Link tables** unfolded, the **Campaigns** schema shows **Contract tenants** and
**Objective tenants**._

### Open a view

Views are saved queries that read like tables, such as **Objective overview**. They are
listed under **Views** in the pane, each with an eye before its name, where a table has a
small table mark: the two are told apart in the same place on every row, and the heading
stays at the top of the list while you scroll through it.

1. Click a view under **Views** in the pane to open it.

A view looks like a table, but it has no **New row** button, no empty row at the end of
the grid, and nothing to import under **CSV**.

![The Tenant paths view open, listed under Views in the pane with an eye before its name, and the rows sorted by Path.](images/getting-started/05-views.png)

_**Tenant paths** open, sorted by **Path**: each of alice's tenants with the tenants above
it. In the pane it sits under **Views**, apart from the tables._

## Jump anywhere with Find…

The **Find…** palette finds tables, schemas, roles, dashboards and the pages —
**Workflow**, **Dashboards**, **SQL**, **Settings** and the **Admin** pages — by name.

1. Press **Ctrl+K** (**Command+K** on a Mac), or click **Find…** in the header.
2. Type part of a name.
3. Click a result, or use the arrow keys to highlight one and press **Enter**.

![The Find… palette with "markets" typed, listing the Markets table, highlighted, and its model page, places.markets.](images/getting-started/06-command-palette.png)

_Typing "markets" finds the **Markets** table ("Rows of places.markets") and
its model page ("Columns, keys, privileges and policies"). The highlighted result opens
when you press **Enter**._

Each table shows up twice: once to open its rows, and once (with its database name, like
`places.markets`) to open its columns and permissions under **Admin**.

## Light and dark

Platform has a light look and a dark one. Until you choose one, the page follows your
computer's own setting. The button in the header, beside your name, turns the page from
one to the other; it says which one it will do, in words.

![The right of the header: the Find… button, a moon button, and alice@example.com.](images/getting-started/08-color-scheme.png)

_The button beside your name says **Dark mode** while the page is light, and **Light mode**
while it is dark._

![The Advertisers table as alice, in the dark look.](images/getting-started/09-dark-mode.png)

_The same page in the dark look: the grid is drawn in the scheme of the page around it._

Your choice is kept with your [settings](#your-settings): the next time you sign in, in
that browser or another, the page is in the scheme you left it in. The **Sign in** card and the sign-in pages have the same button.

## Your settings

**Settings**, in the menu under your name, holds what you have chosen for yourself. Each
choice takes effect as you make it and is kept in the database, where it is yours alone, so
it is the same wherever you sign in.

![The Settings page as alice: Appearance, Dates and times, Starting and Lists.](images/getting-started/10-settings.png)

_The **Settings** page: what you have chosen for yourself, kept under your own name._

- **Colour scheme**: light, dark, or your system's. The button beside your name changes
  the same setting.
- **Time zone**: the zone dates with a time are written in — in the rows, in a search, in a
  CSV and in the answers to SQL. A time you type without a zone is read in it. Until you
  choose one it is the server's.
- **Start page**: where you are taken when you sign in: the first table you may read, the
  workflow, SQL, or a table you pick.
- **Rows a list holds**: the most rows the list of a table, or the answer to a statement,
  holds at once: 5,000 until you choose another number, from 100 to 1,000,000. Every row a
  list holds is kept in your browser's memory. Above 50,000 the page warns you: a list may
  be slow to answer, the page may stop answering while it works, and the browser may close
  the tab when it runs out of memory, losing anything you had not saved.
- **Lists**: the lists under **Admin** keep their columns as you arrange them. **Forget
  them** puts every list back as it was.

![The Start page list open: The first table you may read, Workflow and SQL under Pages, then the tables of each schema.](images/getting-started/11-start-page.png)

_The **Start page** list: the pages of Platform first, then every table you may read, by
schema. Choosing **Workflow** means the site's own address opens the workflow from then
on._

Nothing here changes what you may read or write.

## Sign out

1. Click your name at the right of the header. The menu shows the PostgreSQL version
   you are connected to, **SQL**, **Admin**, **Settings** and **Sign out**.
2. Click **Sign out**. Platform goes back to the **Sign in** card.

![The menu under alice@example.com, showing PostgreSQL 19.0, then SQL and Admin, then Settings and Sign out.](images/getting-started/07-account-menu.png)

_The menu under your name: the database version, the **SQL** and **Admin** sections, and
then **Settings** and **Sign out**._

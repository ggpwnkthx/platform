# Getting started

This chapter shows you how to sign in, find your way around the page, and jump straight
to any table with the **Find…** palette.

## Sign in

Platform signs you in through your organization's sign-in service. There is no separate
Platform password.

1. Open the Platform address your administrator gave you.
2. Click **Sign in with your organization**.
3. Sign in on your organization's page. Platform opens on the first table you may read.

> **Screenshot needed:** the **Sign in** card with the **Sign in with your organization**
> button, and the sign-in page it leads to. Both belong to the published site and your
> organization's sign-in service, which the development version doesn't have.

In the development version used for this manual, the **Sign in** card instead lists the
demo people, each with the groups they belong to. Click a person to become them.

![The development version's Sign in card, listing the four demo people and their groups.](images/getting-started/01-sign-in.png)

*The development version's **Sign in** card lists the demo people instead of sending you
to a sign-in page.*

## Find your way around

After you sign in, Platform opens on a table.

![Alice's first page: the Advertisers table in the Campaigns schema, with the header, the pane and the grid.](images/getting-started/02-layout.png)

*Alice's first page after signing in: the **Advertisers** table, with the header at the
top, the pane on the left and the rows on the right.*

The page has three parts:

- The header, along the top. On the left are the four sections: **Tables**,
  **Views**, **SQL** and **Admin**. On the right are the **Find…** button and your own
  name.
- The pane, on the left. It lists what is in the section you are in. In **Tables**
  and **Views** it starts with a **Schema** picker.
- The page, which fills the rest. Its title is the table's name, with the table's
  database name (for example `campaigns.advertisers`) underneath.

### The four sections

| Section | What it holds |
| --- | --- |
| **Tables** | The tables you may read. This is where you spend most of your time. |
| **Views** | Saved queries that read like tables, such as **Objective overview**. You can browse them, and sometimes change their rows, but you can't add rows to them. |
| **SQL** | A page for typing and running SQL yourself. See [The SQL page](sql.md). |
| **Admin** | Information about the database: who is connected, the roles, the schemas and how they are built. What you can do there depends on your rights. See [Administration](administration.md). |

The section you are in is highlighted in the header.

### Choose a schema

Tables are grouped into *schemas*, a bit like folders. In the Campaigns demo they are
**Campaigns**, **Audiences**, **Measurement** and **Places**, plus **Platform**, which
holds Platform's own tables.

1. In the pane, click the **Schema** picker.
2. Click a schema. Platform opens its first table.

![The Schema picker open in the pane, listing Campaigns, Audiences, Measurement, Places and Platform.](images/getting-started/03-schema-picker.png)

*The **Schema** picker lists only the schemas where you may read something.*

### Find the link tables

Some tables only connect rows of two other tables, for example which tenants a contract
belongs to. Platform folds these away under **Link tables** at the bottom of the
**Tables** list. You usually change them from the row form instead (see
[Pick related rows](editing-data.md#pick-related-rows)).

1. Click **Link tables** in the pane.
2. Click a link table to open it.

![The pane with Link tables unfolded, showing Contract tenants and Objective tenants.](images/getting-started/04-link-tables.png)

*With **Link tables** unfolded, the **Campaigns** schema shows **Contract tenants** and
**Objective tenants**.*

### Open a view

1. Click **Views** in the header. The pane lists the views of the schema.
2. Click a view to open it.

A view looks like a table, but it has no **New row** or **Import CSV** button.

![The Tenant paths view open in the Views section, with Views highlighted in the header and the rows sorted by Path.](images/getting-started/05-views.png)

*The **Views** section with **Tenant paths** open, sorted by **Path**: each of alice's
tenants with the tenants above it.*

## Jump anywhere with Find…

The **Find…** palette finds tables, schemas, roles and the **Admin** pages by name.

1. Press **Ctrl+K** (**Command+K** on a Mac), or click **Find…** in the header.
2. Type part of a name.
3. Click a result, or use the arrow keys and press **Enter**.

![The Find… palette with "markets" typed, listing the Markets table and its model page.](images/getting-started/06-command-palette.png)

*Typing "markets" finds the **Markets** table ("Rows of campaigns_places.markets") and
its model page ("Columns, keys, privileges and policies").*

Each table shows up twice: once to open its rows, and once (with its database name, like
`campaigns_places.markets`) to open its columns and permissions under **Admin**.

## Sign out

1. Click your name at the right of the header. The menu also shows the PostgreSQL version
   you are connected to.
2. Click **Sign out**.

![The menu under alice@example.com, showing PostgreSQL 19.0 and Sign out.](images/getting-started/07-account-menu.png)

*The menu under your name shows the database version and **Sign out**.*

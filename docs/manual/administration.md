# Administration

The **Admin** section describes the database itself: who is connected, who may sign in,
how the schemas and tables are built, and how much space they take. Everyone can open
it, but what you see and what you can change depend on your rights. This chapter is
written for administrators, but planners and viewers can use it to check their own
access.

This chapter assumes you know what tables, schemas and roles are. Changing columns,
privileges, row policies and group members is covered in the next chapter,
[Changing tables and permissions](changing-tables.md).

## Find your way around Admin

Click **Admin** in the header. The pane has three parts:

- **Server**: **Overview**, **Sessions**, **Storage** and **Extensions**.
- **Access**: **Roles**.
- **Schemas**: one link for each schema.

## Read the overview

**Overview** says who you are signed in as, which database and PostgreSQL version you
are on, and how many schemas, tables, views and roles there are. Click a tile's name to
open that page.

![The Admin overview as admin@example.com: Operator of the platform, 4 schemas, 33 roles.](images/administration/01-overview-admin.png)

*As the administrator: the **Operator of the platform** badge, and all 33 roles counted.*

- **Signed in as** is your sign-in name. **Acting as** is the role your statements run
  as; it is usually the same.
- **Operator of the platform** means you may add people and groups.
- **May make schemas** means you may create new schemas.

The counts are what *you* may see, so a planner sees smaller numbers:

![The Admin overview as alice: 4 roles, 1 person who signs in and 3 groups, and no badges.](images/administration/02-overview-alice.png)

*As alice: no badges, and only the 4 roles she can see (herself and her three groups).*

## See who is connected

**Sessions** lists the database connections: the process number (**Process**), the
**Role**, its **State**, **Since** when, and the **Statement** it is running. The
database decides how much of this you see: without the right to see other people's
activity, you see the details of your own sessions only.

> **Screenshot needed:** the **Sessions** page with several people connected. In the
> development version, the database runs inside your own browser, so no other sessions
> exist and the page says "No session here".

The list has the same **Search…**, **Filter**, **Columns**, **Group by…** and
**Export CSV** controls as a table's grid.

## Look up roles

In the database, people and groups are both *roles*. A role that signs in is a
**person**; a role that doesn't is a **group**, which holds rights for its members.
Nobody has a password: people sign in through your organization's sign-in service.

1. In the pane, click **Roles**.

   ![The Roles page as the administrator, listing every person and group.](images/administration/03-roles.png)

   *The administrator sees every role, with its **Kind** (person or group).*

2. Click a role's name to open it. A panel slides in from the right with three tabs.

### What it holds

**What it holds** lists, for every table, whether the role may read (**SELECT**), add
(**INSERT**), change (**UPDATE**) and remove (**DELETE**) rows: **all**, **some** (some
columns only) or **none**. It counts rights the role gets through its groups.

![The campaigns_viewers role open over the Roles list, on What it holds.](images/administration/04-role-holds.png)

*`campaigns_viewers` may read most tables in full, **some** of `campaigns.objectives`,
and none of `campaigns.objective_overview`.*

### Members

**Members** lists who belongs to a group, and whether each may admit others to it.

![The Members tab of campaigns_viewers: campaigns_admins and carol@example.com.](images/administration/05-role-members.png)

*carol is a member of `campaigns_viewers`; `campaigns_admins` may admit others.*

### Default grants

**Default grants** lists the rights that tables and other objects this role creates in
the future start with.

![The Default grants tab of campaigns_viewers, with no default grant.](images/administration/06-role-default-grants.png)

*`campaigns_viewers` creates nothing, so it has no default grants.*

To close the panel, press **Escape**, click the **×**, or use your browser's back button.

A planner sees only their own role and their own groups:

![The Roles page as alice: alice@example.com, campaigns_planners, platform_users and tenant_northwind.](images/administration/07-roles-alice.png)

*Alice sees herself and the three groups she belongs to.*

## Browse a schema

1. In the pane, under **Schemas**, click a schema.
2. Use the tabs to see what it holds: **Tables**, **Types**, **Views**, **Routines**,
   **Sequences**, **Triggers**, **Privileges** (on the schema) and **Other grants** (on
   its routines, sequences and types).

![The Campaigns schema page on its Tables tab, with Diagram and Remove schema buttons.](images/administration/08-schema.png)

*The **Campaigns** schema: each table with its owner, whether row security is on and
whether it keeps versions.*

Click a table's name to open its columns, constraints, privileges and row policies. See
[Changing tables and permissions](changing-tables.md).

The **Routines** tab lists the schema's functions. Some, like `give_access`, are meant to
be run from the [SQL page](sql.md).

![The Routines tab of the Campaigns schema, listing functions such as give_access.](images/administration/09-schema-routines.png)

*The **Routines** tab, with **You may run it** saying whether you may call each one.*

The **Privileges** tab says which roles may use the schema (**USAGE**) and create things
in it (**CREATE**).

![The Privileges tab of the Campaigns schema, listing roles with USAGE and CREATE.](images/administration/10-schema-privileges.png)

*`campaigns_planners` and `campaigns_viewers` may use the **Campaigns** schema.*

## See the diagram

On a schema's page, click **Diagram**. Each box is a table, with its columns; each line
is a foreign key from one table to another. Tables of other schemas that connect to this
one are shown too, by name, without their columns.

![The Diagram of Campaigns: table boxes linked by foreign-key lines.](images/administration/11-diagram.png)

*The diagram of **Campaigns** with the tables of other schemas that point at it.*

Use the **+** and **−** buttons at the bottom left to zoom, and drag the background to
move around. Double-click a table's box to open its columns and permissions; a table of
another schema opens from that schema's own diagram.

## Look after storage

**Storage** lists each table with its size, its number of rows and dead rows (space left
by changed or removed rows that hasn't been reclaimed yet), and when it was last
vacuumed.

![The Storage page: Tables by size, from campaigns_places.geoframes down.](images/administration/12-storage.png)

*The largest tables first.*

Where you own a table or may maintain it, a pencil icon lets you run upkeep on it:

1. Click the pencil icon beside the table.
2. Choose **VACUUM** (reclaim space), **ANALYZE** (update the statistics the database
   plans with) or **REINDEX** (rebuild its indexes) under **Upkeep**.
3. Click **Review statements**, then **Run**.

![The upkeep panel for campaigns.objectives, with Upkeep set to ANALYZE.](images/administration/13-storage-upkeep.png)

*Choosing the upkeep to run on `campaigns.objectives`.*

## See the extensions

**Extensions** lists the add-ons the database server offers, which version is installed,
and which is offered. Where you may:

- **Add extension** installs one by name.
- The pencil icon installs an offered extension, or updates an installed one to the
  offered version.
- The red bin icon removes an installed extension.

![The Extensions page: btree_gist, plpgsql and postgis installed; postgis_raster and postgis_topology offered.](images/administration/14-extensions.png)

*Three extensions are installed; two more are offered.*

Whether you may install an extension is up to the database. Each change is shown as a
statement first, as everywhere else.

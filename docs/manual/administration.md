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

Click **Admin** in the menu under your name. The pane has three parts:

- **Server**: **Overview**, **Sessions**, **Storage**, **Extensions** and — for whoever may
  make something of the workflow — **Workflow**.
- **Access**: **Roles**.
- **Schemas**: one link for each schema.

## Read the overview

**Overview** says who you are signed in as, which database, PostgreSQL version and
Platform version you are on, and how many schemas, tables, views and roles there are.
Click a tile's name to open that page.

![The Admin overview as admin@example.com: Operator of the platform, 4 schemas, 33 roles.](images/administration/01-overview-admin.png)

_As the administrator: the **Operator of the platform** badge, and all 33 roles counted._

- **Signed in as** is your sign-in name. **Acting as** is the role your statements run
  as; it is usually the same.
- **Operator of the platform** means you may add people and groups.
- **May make schemas** means you may create new schemas.

The counts are what _you_ may see, so a planner sees fewer roles:

![The Admin overview as alice: 4 roles, 1 person who signs in and 3 groups, and no badges.](images/administration/02-overview-alice.png)

_As alice: no badges, and only the 4 roles she can see (herself and her three groups)._

## See who is connected

**Sessions** lists the database connections: the process number (**Process**), the
**Role**, its **State**, **Since** when, and the **Statement** it is running. The
database decides how much of this you see: without the right to see other people's
activity, you see the details of your own sessions only.

The bin icon beside a session ends it. It isn't shown beside the session the page itself
is using. As everywhere else, the statement is shown first, and the database decides
whether you may end someone else's session.

> **Screenshot needed:** the **Sessions** page with several people connected. In the
> development version, the database runs inside your own browser, so no other sessions
> exist and the page says "No session here".

The list has the same **Search…**, **Filter**, **Columns**, **Group by…** and
**Export CSV** controls as a table's grid.

## Look up roles

In the database, people and groups are both _roles_. A role that signs in is a
**person**, named by the email address they sign in with; a role that doesn't is a
**group**, which holds rights for its members.

The page says **Nobody has a password**: no role has a password in the database. People
sign in on the site's sign-in page, either with an account that the sign-in service
keeps (which may have a password of its own) or through your organization's sign-in, and
the database lets them in on the token that sign-in gives them. See
[Getting started](getting-started.md#sign-in).

1. In the pane, click **Roles**.

   ![The Roles page as the administrator, listing every person and group with its Kind, Superuser and Sessions.](images/administration/03-roles.png)

   _The administrator sees every role, with its **Kind** (person or group), whether it is
   a **Superuser**, and how many **Sessions** it may have at once (**any** for no
   limit)._

   Where you may change or remove a role, a pencil icon and a bin icon are beside it.

2. Click a role's name to open it. A panel slides in from the right with three tabs.

### What it holds

**What it holds** lists, for every table, whether the role may read (**SELECT**), add
(**INSERT**), change (**UPDATE**) and remove (**DELETE**) rows: **all**, **some** (some
columns only) or **none**. It counts rights the role gets through its groups or through
`PUBLIC` (everyone).

![The viewers role open over the Roles list, on What it holds.](images/administration/04-role-holds.png)

_`viewers` may read most tables in full, **some** of `campaigns.objectives`,
and none of `campaigns.objective_overview`._

### Members

**Members** lists who belongs to a group, whether each **May admit others** to it, and
whether each **Uses its rights** (gets the group's rights without switching to it).

![The Members tab of viewers: admins and carol@example.com, with Add member.](images/administration/05-role-members.png)

_carol is a member of `viewers`; `admins` may admit others._

### Default grants

**Default grants** lists the rights that tables and other objects this role creates in
the future start with.

![The Default grants tab of viewers: No default grant here.](images/administration/06-role-default-grants.png)

_`viewers` has no default grants._

Where you may, **Add member** and **Add default grant** add to these lists. Adding a
member is covered in
[Changing tables and permissions](changing-tables.md#add-someone-to-a-group).

To close the panel, press **Escape**, click the **×**, or use your browser's back button.

A planner sees only their own role and their own groups:

![The Roles page as alice: alice@example.com, planners, platform_users and tenant_northwind.](images/administration/07-roles-alice.png)

_Alice sees herself and the three groups she belongs to._

## Browse a schema

1. In the pane, under **Schemas**, click a schema.
2. Use the tabs to see what it holds: **Tables**, **Types**, **Views**, **Routines**,
   **Sequences**, **Triggers**, **Privileges** (on the schema) and **Other grants** (on
   its routines, sequences and types).

![The Campaigns schema page on its Tables tab, with Diagram and Remove schema buttons.](images/administration/08-schema.png)

_The **Campaigns** schema: each table with its **Owner**, whether **Row security** is
on, whether its **Versions** are kept, and its **Note**._

Click a table's name to open its columns, constraints, privileges and row policies. See
[Changing tables and permissions](changing-tables.md).

The **Routines** tab lists the schema's functions and procedures. Some, like
`give_access`, are meant to be run from the [SQL page](sql.md).

![The Routines tab of the Campaigns schema, listing functions such as give_access.](images/administration/09-schema-routines.png)

_The **Routines** tab: what each one **Returns**, its **Language**, and **You may run
it** saying whether you may call it._

The **Privileges** tab says which roles may reach what is inside the schema (**USAGE**)
and make things in it (**CREATE**).

![The Privileges tab of the Campaigns schema: admins with CREATE and USAGE, five more groups with USAGE.](images/administration/10-schema-privileges.png)

_`planners` and `viewers` may use the **Campaigns** schema; only
`admins` may make things in it._

## See the diagram

On a schema's page, click **Diagram**. Each box is a table. A box draws the columns that
matter: the ones that hold a key to another table, and the ones a key points at. A table
with many columns is folded to those, and its last line says how many are left out (**+
9 more columns**); click the box and they are all shown, click it again and they are
folded away. Each arrow is a foreign key, from the column that holds it to the column it
points at, and says which column that is. Tables of other schemas that connect to this
one are shown too, by name, without their columns.

![The Diagram of Campaigns: table boxes linked by foreign-key lines.](images/administration/11-diagram.png)

_The diagram of **Campaigns** with the tables of other schemas that point at it. The legend
at the top right says what the marks mean: a filled square is a column that holds a key, an
empty one a column a key points at, and a broken border a table in another schema._

![The Objectives table with its columns open, the ones that hold keys and the ones they point at.](images/administration/12-diagram-columns.png)

_A table with many columns is folded to the ones that matter. Clicking the box opens it._

Double-click a table's box to open the table itself, where you can change its columns and
permissions. A table of another schema is administered in that schema, so double-clicking
one does nothing.

Use the **+** and **−** buttons at the bottom left to zoom, and the button below them to
fit the whole diagram on the screen. Drag the background to move around; the map at the
bottom right says where you are in a schema too big for the page. A table under the pointer
keeps the tables a key joins it to in sight, and the rest of the diagram out of the way.

## Look after storage

**Storage** lists each table with its size, its number of rows and dead rows (space left
by changed or removed rows that hasn't been reclaimed yet), and when it was last
vacuumed.

![The Storage page: Tables by size, from places.geoframes down.](images/administration/13-storage.png)

_The largest tables first._

Where you own a table or may maintain it, a pencil icon lets you run upkeep on it:

1. Click the pencil icon beside the table.
2. Choose **VACUUM** (reclaim space), **ANALYZE** (update the statistics the database
   plans with) or **REINDEX** (rebuild its indexes) under **Upkeep**.
3. Click **Review statements**, then **Run**.

![The upkeep panel for campaigns.objectives, with Upkeep set to ANALYZE.](images/administration/14-storage-upkeep.png)

_Choosing the upkeep to run on `campaigns.objectives`._

## See the extensions

**Extensions** lists the add-ons the database server offers, which version is installed,
and which is offered. Where you may:

- **Add extension** installs one by name.
- The pencil icon installs an offered extension, or updates an installed one to the
  offered version.
- The bin icon removes an installed extension.

![The Extensions page: btree_gist, plpgsql and postgis installed; postgis_raster and postgis_topology offered.](images/administration/15-extensions.png)

_Three extensions are installed; two more are offered._

Whether you may install an extension is up to the database. Each change is shown as a
statement first, as everywhere else.

## Finish the workflow

**Workflow** lists what the database's workflow is short of: a procedure no scheduled job
runs, a trigger function no trigger uses, a routine nothing is known to touch. Each row
says what is missing and why, and names the step it is short of — a way to that step on the
workflow page. **Set up** opens the form that would finish it, already filled in; you see
the SQL before anything runs.

The page is shown to whoever may create in a schema or alter a table, and to nobody else.
What a workflow is, and how it is read, is in [The workflow page](workflows.md).

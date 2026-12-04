# Changing tables and permissions

This chapter is for administrators and table owners. It shows you how to add a column,
change who may read and write a table, add a row policy, add someone to a group and add
a new person. It assumes you know SQL and the basics of PostgreSQL permissions.

Every change here works the same way as a change to rows: you fill in a form, Platform
shows the statements it will run, and nothing happens until you click **Run**. The
statements run as you, so the database only accepts changes you have the right to make.
You only see an **Add** button, such as **Add column**, where the database says you may
use it, and most pencil and bin icons likewise. On the **Privileges** and **Row security**
tabs and a group's **Members** tab, the pencil and bin are always there, and the database
refuses a change you may not make.

The examples use `admin@example.com`.

## Open a table's model

1. Click **Admin** in the header.
2. In the pane, under **Schemas**, click the schema.
3. On the **Tables** tab, click the table's name.

You can also press **Ctrl+K** and type the table's database name, such as
`campaigns_places.markets`.

A panel opens over the schema page with the table's owner and six tabs: **Columns**,
**Constraints**, **Indexes**, **Privileges**, **Row security** and **Triggers**. The
**Rows** button at the top right opens the table's rows. Each tab's list has the same
search box, **Filter**, **Columns**, **Group by…** and **Export CSV** as a table's rows.

![The Markets table open over the Places schema, on its Columns tab.](images/changing-tables/01-table-drawer.png)

_The **Markets** table's columns: each one's name, display name (**Shown as**), type,
whether it is required, its default, and what it points at._

The columns without pencil and bin icons, such as `id`, `created_at` and `version`, are
kept by Platform itself.

## Add a column

1. On the **Columns** tab, click **Add column**.
2. Fill in the form:
   - **Name**: the column's database name, such as `region`.
   - **Type**: the kind of value it holds, such as `text`, `integer` or `date`.
   - **Shown as**: the name people see in the grid and the form.
   - **Required (NOT NULL)**, **Unique**, **Indexed**, **Default, in SQL**: the usual
     constraints.
   - **Points at a row of** and **When that row goes**: make it a foreign key.
   - **Numbered by PostgreSQL**: an identity column, which the database numbers itself.
   - **Generated from the row, in SQL**: a column the database works out from the row's
     other columns.
   - **Only these values**, **The least**, **The greatest** and **The longest**: simple
     checks on its values.
   - **Note**: a description of the column.
   - **Where it shows**: **In the list**, **In the row** and **In the filter**, each
     **show**, **hide** or **readonly**: whether the column is shown there, hidden, or
     shown but not to be changed.

   ![The Add column form with Name "region", Type "text" and Shown as "Region".](images/changing-tables/02-add-column.png)

   _A new text column `region`, shown as "Region"._

3. Click **Review statements**.
4. Check the statements and click **Run**.

   ![The Add column dialog with ALTER TABLE … ADD COLUMN "region" text, and the display name saved as metadata.](images/changing-tables/03-add-column-review.png)

   _The column is added with `ALTER TABLE`. Its display name is saved beside it, in the
   same transaction._

The new column appears in the list, and in the table's grid for everyone who may read
it.

![The Markets Columns tab with the new region column at the end of the editable columns.](images/changing-tables/04-column-added.png)

_`region` is now a column of **Markets**._

To change a column, click its pencil icon. The form is the same, without the numbering,
the generated value and the checks, which only a new column can be given here. To remove
a column, click its bin icon; the **Run** button is red, because removing a column removes
its data.

## Change who may read and write a table

The **Privileges** tab lists, for each role, what it holds on the table: **all** of a
privilege, some of its columns (for example **15 columns**), or nothing.

![The Objectives Privileges tab: campaigns_planners holds SELECT, INSERT, UPDATE and DELETE; campaigns_viewers holds SELECT on 15 columns.](images/changing-tables/05-privileges.png)

_Viewers may read 15 of the objectives' columns; planners may read and change all of
them._

To change a role's privileges:

1. Click the pencil icon beside the role. (To give a role that isn't listed some
   privileges, click **Add privilege** and choose the **Role**.)
2. For each privilege, choose **none** or **all**, or, for **SELECT**, **INSERT**,
   **UPDATE** and **REFERENCES**, **columns**. With **columns**, choose the columns in the
   list under it, such as **SELECT: the columns**.

   ![The Change privilege campaigns_viewers form: SELECT set to columns, with the 15 columns listed.](images/changing-tables/06-change-privilege.png)

   _`campaigns_viewers` holds **SELECT** on a list of columns, and nothing else._

3. Click **Review statements**. Platform works out the `GRANT` and `REVOKE` statements
   that turn what the role holds now into what you chose.

   ![The Change privilege campaigns_viewers dialog with GRANT SELECT ("budget") ON TABLE "campaigns"."objectives" TO "campaigns_viewers".](images/changing-tables/07-privilege-review.png)

   _Adding **budget** to the list is one `GRANT` of that column._

4. Click **Run**.

If the database answers that a `GRANT` or `REVOKE` changed nothing, for example because
you may not grant that privilege, Platform treats the warning as a refusal: the whole
change is undone and the dialog shows the database's message.

## Turn row security on and add a row policy

The **Row security** tab has two switches and the table's row policies.

- **Row security on**: when it is off, anyone with a privilege on the table reaches every
  row, and the tab warns you so.
- **The owner is held to it too**: when it is off, the table's owner sees every row.

Clicking a switch shows the `ALTER TABLE` statement that turns it on or off, to review and
run like any other change.

![The Objectives Row security tab: Row security on, and one policy named inherited.](images/changing-tables/08-row-security.png)

_Objectives have row security on, with one policy, `inherited`: an objective is seen by
whoever may see its contract, or a tenant it is shared with._

The policy list shows each policy's **Command**, **Roles**, its **USING** and **WITH
CHECK** expressions, and whether it **Holds you**.

To add a policy:

1. Click **Add policy**.
2. Fill in the form:
   - **Name** and **Command** (`ALL`, `SELECT`, `INSERT`, `UPDATE` or `DELETE`).
   - **Permissive (any one permissive policy lets a row through)**: leave it ticked for
     an ordinary policy. Untick it for a restrictive policy, which every row must also
     pass.
   - **Roles (none: everyone)**: the roles it applies to.
   - **USING: which rows it shows, in SQL** and **WITH CHECK: which rows may be written,
     in SQL**.

   ![The Add policy form: name viewers_current, command SELECT, permissive, and a USING expression.](images/changing-tables/09-add-policy.png)

   _A policy that shows objectives that started within the last year or have yet to
   start._

3. Click **Review statements**, check the `CREATE POLICY` statement, and click **Run**.

   ![The Add policy dialog with CREATE POLICY "viewers_current" ON "campaigns"."objectives" AS PERMISSIVE FOR SELECT TO PUBLIC USING (…).](images/changing-tables/10-policy-review.png)

   _With no roles chosen, the policy applies `TO PUBLIC`, that is, to everyone._

The database checks the expressions when you run the statement. A mistake in them is
refused with the database's own message, and nothing changes.

## Add someone to a group

In the Campaigns demo, a person sees a tenant's rows by being a member of that tenant's
group, such as `tenant_northwind_west`.

1. In **Admin**, click **Roles**, then the group's name.
2. Click the **Members** tab, then **Add member**.
3. Choose the **Member**. Tick **May admit others** if they may add people to the group
   themselves.

   ![The Add member form for tenant_northwind_west with Member bob@example.com.](images/changing-tables/11-add-member.png)

   _Adding bob to the Northwind West tenant's group._

4. Click **Review statements**, then **Run**.

   ![The Add member dialog with GRANT "tenant_northwind_west" TO "bob@example.com".](images/changing-tables/12-add-member-review.png)

   _Membership is a `GRANT` of the group to the person._

To take someone out of a group, click the bin icon beside them on the **Members** tab.

## Add a person

People sign in through the site's sign-in service, which vouches for their email address.
The database then lets them in as the role named by that address, so a new person is a
new role. Nobody has a database password.

Only an operator of the platform sees **Add role**. If you are one, the Admin
**Overview** shows the **Operator of the platform** badge beside **Signed in as**.

1. In **Admin**, click **Roles**, then **Add role**.
2. In **Name**, type the email address the person signs in with, exactly as their sign-in
   carries it: role names are case-sensitive. Leave **Signs in (a person)** ticked.
   Untick it to make a group instead.

   ![The Add role form with Name dana@example.com and Signs in (a person) ticked.](images/changing-tables/13-add-role.png)

   _A person is named by the email address their sign-in carries._

3. Click **Review statements**, then **Run**.

   ![The Add role dialog: CREATE ROLE "dana@example.com" LOGIN, and GRANT "platform_users" TO "dana@example.com".](images/changing-tables/14-add-role-review.png)

   _A new person also joins `platform_users`, which lets them use Platform at all._

A new person sees nothing yet. Add them to the groups that give them rights and tenants,
as in [Add someone to a group](#add-someone-to-a-group).

What else they need before they can sign in depends on how they sign in (see
[Sign in](getting-started.md#sign-in)):

- _Through your organization's own sign-in_, such as a company account: the role is all
  they need. The organization vouches for their address.
- _With an email address and a password_: they also need an account with the site's
  sign-in service, under the same address. The role is not that account, and Platform does
  not make one; whoever runs the sign-in service gives it to them, with its password. On a
  site that lets its administrators manage the sign-in service from Platform, the accounts
  are a table: under **Tables**, the **Sign-in** schema's **Accounts**.

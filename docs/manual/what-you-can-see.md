# What you can see, and why

Platform shows each person only what the database lets them see. This chapter explains
the three rules behind that, and shows the same pages as different demo people. For a
full comparison of the four demo people, see
[Who sees what](README.md#who-sees-what).

## The three rules

Every page runs as you, with your own database account. The database decides three
things:

1. *Which tables you can open.* You need permission to read a table. Tables you can't
   read aren't listed in the pane.
2. *Which columns you see.* Permission can be given on some columns of a table and not
   others. A column you may not read is left out of the grid, the row form, the history
   and CSV exports. It isn't an error, and nothing is hidden by Platform itself.
3. *Which rows you see.* *Row policies* decide which rows each person sees. In the
   Campaigns demo, you see the rows of the tenants you belong to, and of their child
   tenants: a Northwind planner also sees Northwind West, but not Contoso.

The same rules decide what you may change. That's why some people see **New row**,
**Import CSV** or editable cells on a table, and others don't.

## The same table, different rows

Alice plans for Northwind and Northwind West. Bob plans for Contoso. They open the same
**Advertisers** table and see different advertisers.

![The Advertisers table as alice: five advertisers of Northwind and Northwind West.](images/what-you-can-see/01-advertisers-alice.png)

*Alice sees the five advertisers of Northwind and Northwind West.*

![The Advertisers table as bob: three advertisers of Contoso.](images/what-you-can-see/02-advertisers-bob.png)

*Bob sees the three advertisers of Contoso, and none of alice's.*

Neither of them is missing anything by mistake: the line at the bottom says "5 of 5 rows
read" for alice and "3 of 3 rows read" for bob, because the other rows don't exist for
them.

## The same table, different columns

Carol is a viewer for Northwind West. She may read objectives, but not their commercial
terms.

![The Objectives table as alice, with the CPM column and six objectives.](images/what-you-can-see/03-objectives-alice.png)

*Alice sees six objectives, with their **CPM**, and can add rows (**New row**,
**Import CSV**).*

![The Objectives table as carol: three objectives, no CPM column, Columns (9 of 15), and Export CSV but no New row or Import CSV.](images/what-you-can-see/04-objectives-carol.png)

*Carol sees the three Northwind West objectives. There is no **CPM** column, the column
count says **Columns (9 of 15)** where alice's says **Columns (11 of 17)**, and there is
no **New row** or **Import CSV** button: only **Export CSV**.*

When carol opens an objective, its form has no **CPM** or **Budget** field, and every
field is greyed out, because she may read but not change it. Its **Versions** list
leaves those columns out too: the second version also changed the budget, which alice
sees there, but carol sees only the changes she may read. Nor does she get
**Put back version 1**, because she may not change the row.

![Carol's row form for "Spencer holiday appliance run": every field greyed out, no CPM or Budget, and version 2 listing only the Notes and Impressions owed changes.](images/what-you-can-see/05-row-form-carol.png)

*Carol's form shows what she may read, greyed out, and leaves out the commercial terms.
Version 2 shows only the **Notes** and **Impressions owed** changes, not the budget's.*

Because carol may read only some of the objectives' columns, the pane doesn't list
**Objectives** for her, even while she has it open, and **Find…** offers no rows of it.
A search for "objectives" still offers **campaigns.objectives**, but that entry opens the
table's columns, keys, privileges and policies, not its rows. She can still open its rows
by their address, for example from a link a colleague sends.

![Carol's pane for the Campaigns schema: Advertisers, Contract contacts, Contracts, Tenants and Link tables, but no Objectives.](images/what-you-can-see/06-pane-carol.png)

*Carol's pane lists **Advertisers**, **Contract contacts**, **Contracts** and
**Tenants**, but not **Objectives**.*

## When a page is refused

If you open a table or view you may not read at all, for example from an old link, the
page opens but says "permission denied" with the code `42501` instead of showing rows.

![The Objective overview view as carol: "42501 permission denied for view objective_overview".](images/what-you-can-see/07-view-refused-carol.png)

*The **Objective overview** view shows budgets, so carol may not read it.*

Ask an administrator if you think you need access.

## When a table is empty for you

A table can open normally and show no rows at all. That usually means none of its rows
belong to your tenants, or to anything of theirs you may see.

![The Matchbacks table as carol: the column headings, no rows, and "0 of 0 rows read".](images/what-you-can-see/08-no-rows-carol.png)

*Carol may read **Matchbacks**, but a matchback is seen through the objectives it
measures, and none of the demo's matchbacks measures a Northwind West objective. She sees
the column headings and "0 of 0 rows read".*

## What this means for a shared address

When you share a page's address (see
[Share a view by its address](browsing-data.md#share-a-view-by-its-address)), the person
who opens it sees the same search, filter and layout, but only the rows and columns
*they* may see. A filtered view that shows ten rows to you may show three to them, or
none.

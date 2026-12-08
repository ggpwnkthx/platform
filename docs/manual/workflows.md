# The workflow page

**Workflow** is the section beside **Data** in the header: click **Workflow** to open
it. It says what the database does by itself, and how its tables, views and functions
depend on each other: what starts by itself, what each of those leads to, and what is not
wired up yet.

Nothing on this page is kept by Platform. A workflow is a reading of the objects
PostgreSQL already holds, so it is always what the database says now, and the same
objects are drawn for everyone. What you may _make_ here depends on your rights, and
every statement is shown before it runs, as everywhere else in Platform.

The page has four tabs: **Flows**, **Map**, **Functions** and **Run history**. The
pictures in this chapter are taken as `admin@example.com`, the administrator, who may make
everything the page offers; the last one is alice's.

## Flows

**Flows** is where the page starts, and it has three columns: the flows there are to
read, the steps of the one that is open, and the details of one step.

A _flow_ is one thing that starts and everything it leads to. The first column lists them
in two groups:

- **Starts by itself** holds each trigger, scheduled job, event trigger and subscription,
  said as the sentence it starts with — _before insert on audience_tags_ — with how many
  steps it leads to, and its state when that is not simply working.
- **Nothing starts these** holds the functions and procedures nothing is known to start,
  each with how many steps it leads to and how many things it is short of.

![The Workflow page on its Flows tab: the flows listed on the left, the steps of keeps_a_tenant in the middle, and the legend under them.](images/workflows/01-flows.png)

_The page as it opens: the flows on the left, the steps of the first of them in the
middle, and the legend of the lines between the cards underneath._

### Read a flow

1. Click a flow in the list. Its steps are drawn from the top down, from what starts it to
   what that touches.
2. Click a card to open that step's details beside the steps.

The head of the flow says what starts it, when, and how long it is, and holds what may be
done to the thing that starts it: a trigger is switched off with **Disable**, a scheduled
job is paused, run once or unscheduled. Each shows its statement first.

A step's details say what it is, what may be done to it and made from it, what it _uses_
and what it is _used by_ — each a way to that step — and its definition. **Show on the
map** opens the map narrowed to that step and what it is connected to.

![The place flow: the trigger place, the function place_tag it calls, and the audience_tags table it reads, with the table's details open beside them.](images/workflows/02-flow-steps.png)

_The **place** flow: a trigger before insert on `audience_tags` calls the function
`place_tag`, which reads `audience_tags`. The details of the table say what uses it and
how each is known._

### What a workflow is short of

The lines between the cards say how each connection is known, and the legend under the
steps says which is which:

- A solid line is known to PostgreSQL: what a view reads, what a trigger fires on and
  calls, what a publication carries.
- A dotted line was added by hand for a routine, in `platform.workflow_edges`.
- A dashed line was read from a routine's code or a job's command. That is a reading and
  not a fact; a routine that builds its SQL when it runs is marked **dynamic** instead of
  guessed at.

![The flows list scrolled to Nothing starts these: boundary_of with "1 to set up", contract_is_claimable, contract_is_unheld, give_access and others.](images/workflows/03-nothing-starts-these.png)

_**Nothing starts these**: functions and procedures nothing is known to start. Each says
how many steps it leads to, and how many things it is short of._

A routine in that list is short of something: a procedure no job runs, a trigger function
no trigger uses, or a routine nothing is known to touch. Its details say so, and each
suggestion opens a form that is already filled in.

![The function boundary_of: nothing starts it, nothing is known about what it reads, writes or calls, and a suggestion to link it to what it uses.](images/workflows/04-suggestions.png)

_`places.boundary_of` is not known to use anything, and nothing is known to use it.
**Set up** opens the form that would record what it reads._

## The map

**Map** draws the same things as cards, all at once and across, with what connects them
as lines. A database holds much that is connected to nothing, so the map draws what is
connected; the bar over it draws the rest.

![The Map tab: 39 of 59 shown, with the bar over the cards and a small map in the corner.](images/workflows/05-map.png)

_The map as it opens: what is connected, fitted to the page as far as a card can still be
read, with the small map in the corner to say where you are._

- **Find a table, function, trigger…** draws what is named so, and what each of those
  touches.
- The schema picker draws what is in one schema, and what that touches.
- **Show unconnected** draws the tables and functions that touch nothing as well.
- The line beside them says how many of how many are drawn, for example
  **39 of 59 shown**.

![The map narrowed to audience_tags: the trigger place, the function place_tag, the view audience_labels and the table audience_tags.](images/workflows/06-map-narrowed.png)

_Typing `audience_tags` narrows the map to what is named so and what it touches: four
cards, of 59._

Clicking a card opens its details beside the map, where each thing it names is a way to
that card.

![The view audience_labels' details beside the narrowed map: it reads three tables, each known to PostgreSQL.](images/workflows/07-map-details.png)

_The details of `audience_labels`: the three tables it reads, each known to PostgreSQL._

Cards may be moved. Where they are left is what a layout saves: **Save layout as…** keeps
a drawing under a name, in the database, so the layout picker offers it again wherever you
sign in. Dragging from the dot on a card's edge to another card connects the two, and opens
the form for what that pair would make — or says that they cannot be connected.

## Functions and run history

**Functions** lists the functions and procedures with what each uses and what uses it.
**Run history** lists the runs of the scheduled jobs. A name in either opens the same
details as a card does.

![The Functions tab: each function with its kind, what it uses, what uses it and its owner.](images/workflows/08-functions.png)

_The functions and procedures of the demo, each with what it uses and what uses it._

![The Run history tab saying: Scheduling is not set up on this server, so there are no runs to show.](images/workflows/09-run-history.png)

_In the development version PostgreSQL runs inside the page and schedules nothing, so
there are no runs to show. Where the server has a scheduler, a job's runs are listed here
and in the job's own details._

## Add to the workflow

The page makes what it draws. **New** offers everything that may be made, and says what
may not: a scheduled job, a trigger, a function or procedure, a view, a publication, and a
manual link — a record of what a routine reads, writes or calls, for when that cannot be
worked out from its code.

![The Add to the workflow sheet: Trigger, Function or procedure, View, Publication and Manual link, and "Not available to you here: scheduled job."](images/workflows/10-new.png)

_**New** offers what may be made. What may not be made here — a scheduled job, because
this server has no scheduler — is named rather than left out silently._

The same forms open already filled in from three other places: the **+** under a step of
a flow, a suggestion in a step's details, and dragging from one card to another.

1. Open a flow and click the **+** under a step. Only what may follow that step is
   offered: a trigger on that table, a view over it, a publication of it, a job that calls
   that procedure.
2. Choose one, for example **Trigger**. The form is filled in from the step.
3. Click **Review SQL**. Platform shows the statement it will run.
4. Click **Run**. The statement runs as you, in one transaction.

![The Add after audience_tags sheet: what may follow the table audience_tags.](images/workflows/11-add-after.png)

_What may follow `audience_tags`: a trigger on it, a function or procedure, a view over
it, or a publication of it — and nothing that is only for a routine._

![The New trigger form, with Table filled in as audiences.audience_tags, the name stamped and the function audiences.place_tag().](images/workflows/12-new-trigger.png)

_The form is filled in from the step it was opened from: the table is already
`audiences.audience_tags`._

![The statement dialog: CREATE TRIGGER "stamped" BEFORE INSERT ON "audiences"."audience_tags" …, with Cancel and Run.](images/workflows/13-review-sql.png)

_Nothing runs until you have seen its SQL._

![The stamped flow, now in the list: the trigger stamped, the function place_tag and the table audience_tags.](images/workflows/14-made.png)

_What was made starts a flow of its own, and is in the list of them: **stamped**, before
insert on `audience_tags`._

## What you may make

The flows are the same for everyone, because they are what PostgreSQL holds. What you may
add is not: an administrator may make all of it, and a planner or a viewer is offered a
manual link alone.

![The Add to the workflow sheet as alice: only Manual link, and "Not available to you here: scheduled job, trigger, function or procedure, view, publication."](images/workflows/15-new-planner.png)

_As alice, a planner: **New** offers a manual link alone, and names the rest as not
available to her._

# The workflow page

**Workflow** is the section beside **Data** in the header: click **Workflow** to open
it. It says what the database does by itself, and how its tables, views and functions
depend on each other: what starts by itself, and what each of those leads to.

Nothing on this page is kept by Platform. A workflow is a reading of the objects
PostgreSQL already holds, so it is always what the database says now, and the same
objects are drawn for everyone. What you may _make_ here depends on your rights, and
every statement is shown before it runs, as everywhere else in Platform.

The page is one board with three columns: the flows there are to read, the steps of the
one that is open, and the details of one step. The pictures in this chapter are taken as
`admin@example.com`, the administrator, who may make everything the page offers; the last
one is alice's.

## Flows

A _flow_ is one thing that starts and everything it leads to. The first column lists them
in three groups:

- **Needs attention** holds the starts that are not simply working: a last run that failed,
  a start that is switched off or paused, a job that has never run. They are not listed
  again below, so a flow that wants a look is found at the top, and once.
- **Starts by itself** holds the other triggers, scheduled jobs, event triggers and
  subscriptions, said as the sentence it starts with — _before insert on audience_tags_ —
  with how many steps it leads to.
- **Nothing starts these** holds the functions and procedures nothing is known to start,
  each with how many steps it leads to.

Where the server schedules jobs and has run them, a fourth group, **Latest runs**, lists the
last few. The box above the list narrows it to the flows named so.

![The Workflow page: the flows listed on the left, the steps of keeps_a_tenant in the middle, and the legend under them.](images/workflows/01-flows.png)

_The page as it opens: the flows on the left, the steps of the first of them in the
middle, and the legend of the lines between the cards underneath._

### Read a flow

1. Click a flow in the list. Its steps are drawn from left to right, from what starts it to
   what that touches. The card that starts the flow is marked at its left edge, and says
   when it starts; every other card says what led to it — _Called by place_, _Read by
   place_tag_.
2. Click a card to open that step's details beside the steps.

A trigger's own table is what starts it, and the trigger's card says so — _Before insert on
audience_tags_. The table is a step of the flow only where the flow touches it again, as
when the trigger's function reads it.

The head of the flow says what starts it, when, and how long it is, and holds what may be
done to the thing that starts it: a trigger is switched off with **Disable**; a scheduled
job is paused, run once or unscheduled, under **More**. Each shows its statement first.

What takes a start away — **Disable**, **Unschedule** — says above its statement what
depends on it: what follows it, and what nothing else would start once it is gone. A job's
details list its runs, each with how it ended, when it started, how long it took and what
it said, in full.

A step's details have up to four parts, in the order they are wanted: what it is short of,
what may be done to it, what it is connected to — **Uses** and **Used by**, each a way to
that step — and its **Definition**, which is shown when you ask for it.

![The place flow: the trigger place, the function place_tag it calls, and the audience_tags table it reads, with the table's details open beside them.](images/workflows/02-flow-steps.png)

_The **place** flow: a trigger before insert on `audience_tags` calls the function
`place_tag`, which reads `audience_tags`. The details of the table say what uses it._

### How a connection is known

The lines between the cards say how each connection is known, and the legend under the
steps says which is which — and only for what the drawing holds, so a flow of triggers and
functions joined by what PostgreSQL records has one line to explain and not three:

- A solid line is known to PostgreSQL: what a view reads, what a trigger fires on and
  calls, what a publication carries.
- A dotted line was added by hand for a routine, in `platform.workflow_edges`.
- A dashed line was read from a routine's code or a job's command. That is a reading and
  not a fact; a routine that builds its SQL when it runs is marked **dynamic** instead of
  guessed at.

In a step's details a connection that is not known to PostgreSQL says so beside its name —
_added by hand_ or _read from its code_ — and one that is known to PostgreSQL says nothing
more. A link added by hand may be taken away from there, with **Remove**, which says what
it takes away before it runs.

![The flows list scrolled to Nothing starts these: boundary_of, contract_is_claimable, contract_is_unheld, give_access and others.](images/workflows/03-nothing-starts-these.png)

_**Nothing starts these**: functions and procedures nothing is known to start, each with
how many steps it leads to._

## What a workflow is short of

A routine may be short of something: a procedure no job runs, a trigger function no trigger
uses, or a routine nothing is known to touch. The step's details say so, under
**Suggestions**, and each opens a form that is already filled in.

![The function boundary_of: nothing starts it, nothing is known about what it reads, writes or calls, and a suggestion to link it to what it uses.](images/workflows/04-suggestions.png)

_`places.boundary_of` is not known to use anything, and nothing is known to use it.
**Set up** opens the form that would record what it reads._

The whole list of them is in **Admin** > **Workflow**, for whoever may make something of
the workflow. It is the administrator's work list: every routine that is short of
something, why, and the step it is short of — a way to that step on the workflow page.

![Admin > Workflow: what the workflow is short of, each with why, the step it is of, and Set up.](images/workflows/05-to-set-up.png)

_What the workflow is short of, in the administration. Each row opens the form that would
finish it._

## Add to the workflow

The page makes what it draws, for those who may. **New** offers everything that may be
made, and says what may not: a scheduled job, a trigger, a function or procedure, a view, a
publication, and a manual link — a record of what a routine reads, writes or calls, for
when that cannot be worked out from its code.

![The Add to the workflow sheet: Trigger, Function or procedure, View, Publication and Manual link, and "Not available to you here: scheduled job."](images/workflows/06-new.png)

_**New** offers what may be made. What may not be made here — a scheduled job, because
this server has no scheduler — is named rather than left out silently._

The same forms open already filled in from two other places: the **+** at the edge of a
step of a flow, and a suggestion in a step's details.

1. Open a flow and click the **+** at the right edge of a step. Only what may follow that
   step is offered: a trigger on that table, a view over it, a publication of it, a job that calls
   that procedure.
2. Choose one, for example **Trigger**. The form is filled in from the step.
3. Click **Review SQL**. Platform shows the statement it will run.
4. Click **Run**. The statement runs as you, in one transaction.

![The Add after audience_tags sheet: what may follow the table audience_tags.](images/workflows/07-add-after.png)

_What may follow `audience_tags`: a trigger on it, a function or procedure, a view over
it, or a publication of it — and nothing that is only for a routine._

![The New trigger form, with Table filled in as audiences.audience_tags, the name stamped and the function audiences.place_tag().](images/workflows/08-new-trigger.png)

_The form is filled in from the step it was opened from: the table is already
`audiences.audience_tags`._

![The statement dialog: CREATE TRIGGER "stamped" BEFORE INSERT ON "audiences"."audience_tags" …, with Cancel and Run.](images/workflows/09-review-sql.png)

_Nothing runs until you have seen its SQL._

![The stamped flow, now in the list: the trigger stamped, the function place_tag and the table audience_tags.](images/workflows/10-made.png)

_What was made starts a flow of its own, and is in the list of them: **stamped**, before
insert on `audience_tags`._

## What you may make

The flows are the same for everyone, because they are what PostgreSQL holds. What you may
add is not: an administrator may make all of it. Whoever may neither create in a schema
nor alter a table reads the same board and is offered nothing to do — no **New**, no **+**
at a step, nothing to do to what starts a flow, and no **Workflow** in **Admin**.

![The workflow page as alice, a planner: the flows, the steps of place, and the details of audience_tags, with nothing to make and nothing to do.](images/workflows/11-planner.png)

_As alice, a planner: the same flows, the same steps and the same details, and nothing to
make or to change._

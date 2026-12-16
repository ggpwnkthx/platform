# The workflow page

**Workflow** is the section beside **Data** in the header: click **Workflow** to open it. It is
where this database hands work to processes outside it:

- a _handler_ is such a process, registered by name;
- a _pipeline_ is steps in an order, each naming the handler that does it;
- a _run_ is one start of a pipeline;
- a _job_ is one step of a run, kept in the queue until a handler claims it.

The database keeps the queue, the claims and what each attempt did. The handler does the work, as
a role of its own, so that role's grants and row policies apply to what it writes as they do to
anything else that role does. Nothing here runs by itself: a handler comes to PostgreSQL and
claims what is ready.

The page is one board with three columns: the pipelines and the handlers, the plan of the
pipeline that is open, and the details of one step. The pictures in this chapter are taken as
`admin@example.com`, the administrator; the last is alice's.

![The Workflow page as it opens: the pipelines and handlers on the left, an empty plan in the middle, and a New pipeline button.](images/workflows/01-empty.png)

_The page as it opens, before anything has been planned._

## Register a handler

A step names the handler that does it, so a handler is registered first. **New handler** asks for
its name, the role whose members may claim its work, how long a claim holds before another may
take the job, and how many attempts a job of it has. Registering one is a statement, shown before
it runs, as everywhere else in Platform.

![The New handler form, with Name, Runner, Lease, Attempts and What it does.](images/workflows/02-handler.png)

_What a handler is: a name a step may name, and who may run it._

## Plan a pipeline

**New pipeline** starts a plan that is held on the page until it is saved. **Details** gives it
its name, says what it is for, and says who else may start a run of it. A pipeline is named by a
lowercase word, because a run and a job carry that name.

A plan is made of steps. **Add a step** makes the first one — the step that starts the run — and
the **+** at the right edge of a step adds one that comes after it. A step names the handler that
does it, what it comes after, and what it is given: by default the run's payload, or an object of
the keys you name, each taken from the result of a step before it — the whole result, or the part
at a path in it.

![The New step form, with Name load, Handler loader, Comes after extract, and the JSON of what it is given.](images/workflows/03-new-step.png)

_A step: what it is called, who does it, what it comes after and what it is given._

A step may come only after steps written before it, which is what keeps a plan in order and
without a cycle. The plan says so where it does not hold together, and **Save** stays out of reach
until it does.

![The plan of nightly: the step extract, which starts the run, and the step load after it, with the details of load beside them.](images/workflows/04-plan.png)

_The plan as it is held: two steps, one line between them, and **not saved** until you save it._

## Save it

**Save** writes the plan as one statement, which is shown before it runs. Nothing else on the page
writes: a step added, changed or removed changes the plan that is held, and the plan is saved when
you say so. A pipeline is changed by the one who made it and by an operator.

![The statement dialog: INSERT INTO platform.pipelines …, with Cancel and Run.](images/workflows/05-review-sql.png)

_Nothing is written until you have seen its SQL._

## Start a run

**Run…** starts a run of the pipeline as it is saved. It asks what the run is given, and the name
it is started under: starting it again under that name is the same run, and not a second one.

![The Start a run form, with what the run is given and the name it is started under.](images/workflows/06-run.png)

_A run is given what it is given, and may be named._

The steps that come after nothing are queued at once, for the handlers that do them. The rest are
queued as the steps before them are done.

## What a run says

The box beside the pipeline's name chooses which run the plan shows — the latest by default. Each
step's card says what its job in that run is: waiting, held by a handler, done, or dead with its
attempts spent. Click a step to read its details: what it is, and what that run says of it — what
it was given, what it returned, what it said when it failed, and each attempt it took, who held it
and how long it took.

![The plan with a run chosen: extract is queued and its details say what it was given; load is not queued until extract is done.](images/workflows/07-run.png)

_A run of the pipeline: the first step waits for a handler, and the second waits for the first._

A job that fails is tried again later, and is dead when its attempts are spent. A claim that is
not renewed runs out, and another handler may take the job; a step that may be tried twice is
written to be done twice without harm.

## What you may change

The plan of a pipeline is shown to whoever may see it: the one who made it, those it is shared
with, an operator, and whoever may run one of its handlers — who must read it to do the work it
hands out. Only the one who made it and an operator may change or delete it.

![The workflow page as alice: no pipeline has been planned that she may see, and nothing to save or delete.](images/workflows/08-reader.png)

_As alice, a planner: nothing she may see has been planned, so there is nothing to plan and
nothing to change._

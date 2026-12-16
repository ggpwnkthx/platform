import type { ReactNode } from 'react'
import { click, go, then, type } from './act.ts'
import type { Aim } from './find.ts'
import type { Moment } from './watch.ts'

/**
 * The tour: what it teaches, in the order it teaches it. Each step says what to do, what
 * to look at, and how the coach knows it is done — which is always something a person
 * could see: the address, what is on the page, what is open. A step with no way of being
 * done is one to read and go on from.
 */
export interface Step {
  id: string
  title: string
  body: ReactNode
  /** The address the step is about. The coach goes there when the reader asks to be shown. */
  at?: string
  /** What the ring is drawn around. */
  aim?: Aim
  /** Whether the reader has done it. */
  done?: (now: Moment) => boolean
  /** What the coach does when the reader asks to be shown. It never runs a statement, and never signs anyone out. */
  show?: () => void
  /** A nudge, for when the step is not getting done. */
  hint?: ReactNode
  /** Why this step is not part of the deployment the reader is in, if it is not. */
  aside?: (now: Moment) => string | null
}

export interface Chapter {
  id: string
  title: string
  summary: string
  steps: Step[]
}

/** The things most steps point at. */
const pane: Aim = { role: 'navigation', name: 'Pane' }
const main: Aim = { role: 'main' }
const account: Aim = { role: 'button', name: /^Signed in as / }
const tools: Aim = { role: 'grid', name: 'Rows of tools' }
const loans: Aim = { role: 'grid', name: 'Rows of loans' }
const findButton: Aim = { role: 'button', name: /^Find/ }
const palette: Aim = { role: 'textbox', name: 'Find' }
const dialog: Aim = { role: 'dialog' }
const sam: Aim = { role: 'button', name: /sam@example\.com/ }
/** The tab a table's model is showing: the one the reader has chosen, of its parts. */
const openTab = (name: string): Aim => ({ css: '[role="tab"][aria-selected="true"]', name })
const librarian: Aim = { role: 'button', name: /librarian@example\.com/ }

/** A row of a list, by something it says. */
const rowOf = (list: Aim, said: RegExp): Aim => ({ role: 'row', name: said, within: list })
/** The button that opens a row. */
const openRow = (list: Aim, said: RegExp): Aim => ({
  role: 'button',
  name: /^Open row/,
  within: rowOf(list, said),
})
/** A link of the pane, by its name. */
const paneLink = (name: string): Aim => ({ role: 'link', name, within: pane })

const isAt = (now: Moment, path: string) => now.path === path
/** A row's page: the table's address, and something after it. */
const isRowOf = (now: Moment, table: string) =>
  new RegExp(`^/data/library/${table}/.+`).test(now.path)
/** A dashboard's own page: its address, and nothing after it. */
const isDashboard = (now: Moment) => /^\/dashboards\/[0-9a-f-]{36}$/.test(now.path)
/** A dashboard in the builder: its address, and the builder after it. */
const isBuilder = (now: Moment) => /^\/dashboards\/[0-9a-f-]{36}\/edit$/.test(now.path)

/** What is written in the box an aim finds, as the page holds it. */
function written(now: Moment, aim: Aim): string {
  const el = now.find(aim)
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el.value.trim() : ''
}

/** How many conditions the address's filter holds. */
/**
 * Whether the address's filter holds the condition a step asks for: one on that column, with
 * that value. A group of conditions is made with the first column and nothing in it, so a step
 * that asks for a condition of the reader's own is done by this, and not by the group alone.
 */
function holds(now: Moment, column: string, value: string): boolean {
  const said = now.search.get('filter')
  if (!said) return false
  try {
    const filter = JSON.parse(said) as {
      groups?: { conditions?: { column?: string; value?: unknown }[] }[]
    }
    return (filter.groups ?? []).some((group) =>
      (group.conditions ?? []).some(
        (one) =>
          one.column === column &&
          String(one.value ?? '')
            .trim()
            .toLowerCase() === value.toLowerCase()
      )
    )
  } catch {
    return false
  }
}

/** The words the list is searched for, as the address holds them. */
const searched = (now: Moment) => (now.search.get('search') ?? '').trim().toLowerCase()

/** Why a step about Sam is not to be done here: Sam is one of the page's own people. */
const needsSam = (now: Moment) =>
  now.signed === 'sam@example.com' || (now.signed === null && now.find(sam) !== null)
    ? null
    : 'This step is about what Sam sees. Sign in as Sam — or skip it.'

/**
 * Why a step about a change that waits is not to be done here: the reader's settings write
 * each change as it is made, so there is nothing staged to read, and no button to save it with.
 */
const needsReview = (now: Moment) =>
  now.savedAtOnce
    ? 'Your settings save each change as you make it, so nothing waits here to be read or saved. Choose Show me first under Saving in Settings, and this chapter can be walked; otherwise skip these steps.'
    : null

const chapters: Chapter[] = [
  {
    id: 'first-look',
    title: 'First look',
    summary: 'Signing in, the frame of every page, and the rows of a table.',
    steps: [
      {
        id: 'sign-in',
        title: 'Sign in as yourself',
        body: (
          <>
            This site runs entirely in your browser: PostgreSQL itself, with a small library in it,
            and nothing is sent anywhere. Each page is drawn as the person you sign in as, with that
            person's rights — so choose <b>the librarian</b> to begin. They look after the library
            and see all of it.
          </>
        ),
        aim: librarian,
        done: (now) => now.signed !== null,
      },
      {
        id: 'frame',
        title: 'The frame',
        body: (
          <>
            Every page has the same frame. Across the top: <b>Data</b>, <b>Workflow</b> and{' '}
            <b>Dashboards</b>, <b>Find…</b>, the button that turns the page from light to dark,{' '}
            <b>Help</b> — which says how a list is worked, and how changes are saved — and the menu
            under your name, where SQL, Admin and Settings are. On the left, the pane: what you may
            read. The rest is the page.
          </>
        ),
        aim: { role: 'banner' },
      },
      {
        id: 'pane',
        title: 'The pane lists what you may read',
        body: (
          <>
            The pane is the map of the data: a schema, the tables it holds, and its views. You see
            only what your rights let you read — a table you may not read is not listed at all. Open{' '}
            <b>Tools</b>.
          </>
        ),
        aim: paneLink('Tools'),
        done: (now) => isAt(now, '/data/library/tools'),
        show: () => go('/data/library/tools'),
      },
      {
        id: 'rows',
        title: 'Rows, as a grid',
        body: (
          <>
            One row a line, one column a field, numbered down the side. Press a column's name to
            sort by it, and again to turn the order round; the arrow at its end holds a menu of what
            else may be done to it; drag its edge to make it wider, its head to move it. Under the
            grid, how many rows there are. Sort the tools by <b>Name</b>.
          </>
        ),
        aim: { role: 'columnheader', name: 'Name', within: tools },
        done: (now) => /name/.test(now.search.get('sort') ?? ''),
        show: () => click({ role: 'columnheader', name: 'Name', within: tools }),
      },
    ],
  },
  {
    id: 'finding',
    title: 'Finding rows',
    summary: 'Search, filters, the address that carries a view, and the palette.',
    steps: [
      {
        id: 'search',
        title: 'Search',
        body: (
          <>
            Type a word, and the list is narrowed to the rows that hold it in any column you may
            read. Try <b>drill</b>.
          </>
        ),
        at: '/data/library/tools',
        aim: { role: 'textbox', name: 'Search' },
        // The word itself, and not its first letter: the step is done by the search it asks for.
        done: (now) => isAt(now, '/data/library/tools') && searched(now) === 'drill',
        show: () => {
          go('/data/library/tools')
          then(() => type({ role: 'textbox', name: 'Search' }, 'drill'))
        },
        hint: (
          <>
            Write <b>drill</b> in the box beside <b>Filter</b>. The step is done when the list is
            searched for that word; if it is searched for another, clear the box and write that.
          </>
        ),
      },
      {
        id: 'filter',
        title: 'Filter',
        body: (
          <>
            A filter holds the rows to conditions: a column, what is asked of it, and a value. Press{' '}
            <b>Filter</b> and make one — <b>Category</b> is <b>power</b>. A condition narrows
            nothing until it holds a value. Every group is asked; within a group, all of its
            conditions are, or any one of them.
          </>
        ),
        at: '/data/library/tools',
        aim: { role: 'button', name: /^Filter/ },
        done: (now) => isAt(now, '/data/library/tools') && holds(now, 'category', 'power'),
        show: () => {
          go('/data/library/tools')
          then(() => click({ role: 'button', name: /^Filter/ }))
        },
        hint: (
          <>
            Press <b>Filter</b>. Choose <b>Category</b> in the first box, leave the second on{' '}
            <b>is</b>, and choose <b>power</b> in the third.
          </>
        ),
      },
      {
        id: 'address',
        title: 'The address is the view',
        body: (
          <>
            Everything you did to the list — the search, the filter, the sort, the columns — is in
            the address after the <b>#</b>. Copy it and send it: whoever may read the table opens
            the same list. Nothing about it is kept anywhere else.
          </>
        ),
      },
      {
        id: 'palette',
        title: 'Find anything',
        body: (
          <>
            Press <b>Find…</b>, or Ctrl+K. The palette opens over the page: type to find a table, a
            row of the model, a role, a page.
          </>
        ),
        aim: findButton,
        done: (now) => now.find(palette) !== null,
        show: () => click(findButton),
      },
      {
        id: 'palette-go',
        title: 'Jump straight to a table',
        body: (
          <>
            Type <b>tools</b> and choose <b>Tools</b> — the one that says{' '}
            <b>Rows of library.tools</b>. The palette offers only what you may read, so a table that
            is not there is one you have no right to.
          </>
        ),
        done: (now) => isAt(now, '/data/library/tools') && now.find(palette) === null,
        show: () => {
          click(findButton)
          then(() => type(palette, 'tools'))
        },
        hint: (
          <>
            The palette lists a table's rows and its model under names alike: choose the entry whose
            description is <b>Rows of library.tools</b>.
          </>
        ),
      },
    ],
  },
  {
    id: 'changing',
    title: 'Changing rows',
    summary: 'Staged edits, the statements behind them, and what the database refuses.',
    steps: [
      {
        id: 'edit',
        title: 'Change a cell',
        body: (
          <>
            Click the <b>Shelf</b> of the cordless drill, write <b>A9</b> over it and press Enter.
            The cell changes colour, and the bar under the grid says what was changed, row by row:
            nothing has been written to the database yet. A single change may be put back from that
            bar, and the changes wait with the table they were made in — which the pane marks —
            until you leave the table and come back to it.
          </>
        ),
        at: '/data/library/tools',
        aim: { role: 'gridcell', name: 'A1', within: tools },
        done: (now) => now.find({ role: 'status', name: /not yet written/ }) !== null,
        show: () => go('/data/library/tools'),
        aside: needsReview,
        hint: (
          <>
            Find the cell that says <b>A1</b> in the <b>Shelf</b> column, click it, type <b>A9</b>{' '}
            and press Enter. If the list is narrowed by a search or a filter, press <b>Show me</b>{' '}
            first.
          </>
        ),
      },
      {
        id: 'review',
        title: 'Read what will run',
        body: (
          <>
            Press <b>Save changes…</b>. The dialog says in words what will change, and that it runs
            as you, in one transaction. <b>Show the SQL</b> opens the statements that will run, and
            the values they will be given — the first five of a long list, and the rest on request.
            What is shown is what runs.
          </>
        ),
        aim: { role: 'button', name: 'Save changes…' },
        done: (now) => now.dialogOpen,
        show: () => click({ role: 'button', name: 'Save changes…' }),
        aside: needsReview,
      },
      {
        id: 'run',
        title: 'Run it',
        body: (
          <>
            Press <b>Save</b>. PostgreSQL checks the change — that the row is still the version you
            saw, that the value is one the column may hold — and writes it. A notification says it
            is done, and the grid shows what was written.
          </>
        ),
        aim: { role: 'button', name: 'Save', within: dialog },
        done: (now) => now.ran > 0 && !now.dialogOpen && now.notices.length > 0,
        show: () => click({ role: 'button', name: 'Save changes…' }),
        aside: needsReview,
      },
      {
        id: 'row',
        title: 'Open a row',
        body: (
          <>
            A row has a page of its own: press the button at the start of the <b>stud finder</b>{' '}
            row.
          </>
        ),
        at: '/data/library/tools',
        aim: openRow(tools, /Stud finder/),
        done: (now) => isRowOf(now, 'tools'),
        show: () => go('/data/library/tools'),
      },
      {
        id: 'form',
        title: 'The row form',
        body: (
          <>
            The form is drawn from what PostgreSQL says the table is: each column's type, what may
            be left empty, what it points at. A column held to a few values is a choice; a column
            that points at another table is a picker of that table's rows; a JSON column is a JSON
            editor. Beside it: who made the row and when, the rows that point at it, and its
            versions.
          </>
        ),
        aim: { role: 'main' },
      },
      {
        id: 'versions',
        title: 'Every row keeps its versions',
        body: (
          <>
            The stud finder has been changed since it was made, so it has two versions: what it is
            now, and what it was, each with who changed it and what the change was — the server's
            own user here, <code>postgres</code>, which put the demonstration rows in.{' '}
            <b>Put back version 1</b> fills the form with the old values, and still writes nothing
            until you review and run.
          </>
        ),
        aim: { role: 'heading', name: 'Versions' },
      },
      {
        id: 'loan',
        title: 'A row with a rule in it',
        body: (
          <>
            Go to the loans — <b>Show me</b> takes you there — and open the loan of the{' '}
            <b>cordless drill</b>. A loan may not be returned before the day it was lent: that is a
            rule of the database, not of this page, and no page can switch it off.
          </>
        ),
        at: '/data/library/loans',
        aim: openRow(loans, /Cordless drill/),
        done: (now) => isRowOf(now, 'loans'),
        show: () => go('/data/library/loans'),
      },
      {
        id: 'refuse',
        title: 'The database has the last word',
        body: (
          <>
            Write <b>2020-01-01</b> in <b>Returned on</b> — before the day it was lent — then press{' '}
            <b>Save this row…</b> and <b>Save</b>. PostgreSQL refuses, and says why, in its own
            words; the dialog adds which of the statements was refused, and that nothing was
            written.
          </>
        ),
        aim: { role: 'textbox', name: 'Returned on' },
        done: (now) => now.refused,
        show: () => type({ role: 'textbox', name: 'Returned on' }, '2020-01-01'),
        hint: (
          <>
            Fill <b>Returned on</b> with <b>2020-01-01</b>, press <b>Save this row…</b>, then{' '}
            <b>Save</b>.
          </>
        ),
      },
      {
        id: 'mend',
        title: 'Put it right, and run again',
        body: (
          <>
            Nothing was written: the whole change was undone. Press <b>Cancel</b>, write a date on
            or after the day it was lent — today will do — and save it again. This time it is
            written.
          </>
        ),
        done: (now) =>
          now.ran > 0 && !now.dialogOpen && now.notices.some((said) => /Save this row/.test(said)),
      },
    ],
  },
  {
    id: 'access',
    title: 'What you can see',
    summary: 'The same interface, as another person: fewer rows, fewer columns.',
    steps: [
      {
        id: 'who',
        title: 'You are a database login',
        body: (
          <>
            The name in the corner is a PostgreSQL login. Every page is drawn from what PostgreSQL
            lets that login read, and every change is written as them: there is no application
            account behind the page. Press the name to see what is under it.
          </>
        ),
        aim: account,
      },
      {
        id: 'sign-out',
        title: 'Sign out',
        body: (
          <>
            Press your name, then <b>Sign out</b>. You will come back in as someone else.
          </>
        ),
        aim: account,
        done: (now) => now.signed === null,
        show: () => click(account),
      },
      {
        id: 'sam',
        title: 'Be a member',
        body: (
          <>
            Sign in as <b>sam@example.com</b>. Sam is a member of the library: the same interface,
            the same tables — and fewer rows.
          </>
        ),
        aim: sam,
        done: (now) => now.signed === 'sam@example.com',
        show: () => click(sam),
        aside: (now) =>
          now.signed === null && now.find(sam) === null
            ? 'This deployment has no example members: its administrator makes people on the Roles page. Skip what follows.'
            : null,
      },
      {
        id: 'sam-loans',
        title: 'Sam sees their own loans',
        body: (
          <>
            Open <b>Loans</b>. The librarian saw eight; Sam sees three. The page hides nothing: a
            row policy in the database says which loans a member may read, and the page is given
            only those rows.
          </>
        ),
        aim: paneLink('Loans'),
        done: (now) => isAt(now, '/data/library/loans') && now.find(loans) !== null,
        show: () => go('/data/library/loans'),
        aside: needsSam,
      },
      {
        id: 'sam-tools',
        title: 'Sam sees fewer columns',
        body: (
          <>
            <b>Tools</b> is not in the pane at all: Sam is granted some of its columns, and not the
            table. Open it by its address — <b>Show me</b> takes you there — and look: the{' '}
            <b>Replacement cost</b> column is missing. A column you may not read is not drawn, and
            cannot be searched or sorted by.
          </>
        ),
        aim: tools,
        done: (now) => isAt(now, '/data/library/tools') && now.find(tools) !== null,
        show: () => go('/data/library/tools'),
        aside: needsSam,
      },
      {
        id: 'librarian',
        title: 'Back to the librarian',
        body: (
          <>
            Sign out and sign in again — as <b>librarian@example.com</b> here, or as yourself on a
            deployment. The rest of the tour is the librarian's.
          </>
        ),
        done: (now) => now.signed !== null && now.signed !== now.signedBefore,
        show: () => click(account),
        aside: (now) =>
          now.signed === null && now.find(librarian) === null
            ? 'This deployment has no librarian@example.com: sign in as yourself.'
            : null,
      },
    ],
  },
  {
    id: 'dashboards',
    title: 'Dashboards',
    summary:
      'A page built out of the tables you may read: its widgets, and whom it is shared with.',
    steps: [
      {
        id: 'dash-open',
        title: 'The dashboards',
        body: (
          <>
            <b>Dashboards</b> is a section of its own, beside Data and Workflow. A dashboard is a
            page someone builds out of the tables they may read: numbers, charts, lists, a card of
            words. Nothing of what a widget shows is kept — each one names the table and the columns
            it asks for, and every reader's own PostgreSQL answers — so two people who open the same
            dashboard are shown their own rows. Open it.
          </>
        ),
        at: '/dashboards',
        aim: { role: 'link', name: 'Dashboards', within: { role: 'banner' } },
        done: (now) => isAt(now, '/dashboards'),
        show: () => go('/dashboards'),
      },
      {
        id: 'dash-new',
        title: 'Make one',
        body: (
          <>
            There are none yet. Press <b>New dashboard</b>. The builder opens on an empty board, and
            nothing is written as you work: what you make is a draft until you save it, and saving
            is shown as the statement it is, like every other change.
          </>
        ),
        at: '/dashboards',
        aim: { role: 'link', name: 'New dashboard' },
        done: (now) => isAt(now, '/dashboards/new'),
        show: () => click({ role: 'link', name: 'New dashboard' }),
      },
      {
        id: 'dash-name',
        title: 'Name it, and say whom it is for',
        body: (
          <>
            Call it <b>The library</b>. The notes are yours to write: what the dashboard is for.{' '}
            <b>Shared with</b> says who may read it besides you — and a dashboard is shown only to
            those who may read every column it names.
          </>
        ),
        // The box is labelled Name, and marked as one that must be filled in.
        aim: { role: 'textbox', name: /^Name/ },
        done: (now) => written(now, { role: 'textbox', name: /^Name/ }) !== '',
        show: () => type({ role: 'textbox', name: 'Name' }, 'The library'),
        hint: (
          <>
            Write <b>The library</b> in the <b>Name</b> box at the top of the builder.
          </>
        ),
      },
      {
        id: 'dash-widget',
        title: 'Add a widget',
        body: (
          <>
            Press <b>Add widget</b>. A widget is drawn from one table or view you may read, and each
            kind asks for something different: a <b>stat</b> adds up numbers, a <b>chart</b> groups
            rows by a column, a <b>table</b> shows the rows themselves, a <b>card of words</b> says
            something and leads somewhere. Sixteen kinds are drawn, and each is made in this drawer.
          </>
        ),
        aim: { role: 'button', name: 'Add widget' },
        done: (now) => now.find({ role: 'dialog', name: 'New widget' }) !== null,
        show: () => click({ role: 'button', name: 'Add widget' }),
      },
      {
        id: 'dash-stat',
        title: 'A number from the library',
        body: (
          <>
            Call it <b>Tools</b>, and choose <b>Stat — what something comes to</b> in <b>Kind</b>.
            Then choose the schema <b>Library</b> and the relation <b>Tools</b>, and press{' '}
            <b>Metric</b>: a stat adds up at least one thing, and the first of them counts the rows.
            The card on the board is drawn as you make it, so what you are asking for is seen while
            it is asked.
          </>
        ),
        aim: { role: 'region', name: 'Tools' },
        done: (now) => /\d/.test(now.text({ role: 'region', name: 'Tools' })),
        hint: (
          <>
            In the drawer: write <b>Tools</b> in <b>Name</b>, choose <b>Stat</b> in <b>Kind</b>,{' '}
            <b>Library</b> in <b>Schema</b> and <b>Tools</b> in <b>Relation</b>, then press{' '}
            <b>Metric</b>. The step is done when the card named <b>Tools</b> shows a number.
          </>
        ),
      },
      {
        id: 'dash-keep',
        title: 'Keep it',
        body: (
          <>
            Press <b>Done</b>. What the drawer held was the builder's own until then; now the widget
            is in the draft, and the builder says how many changes are not saved. Closing the drawer
            any other way — Escape, its cross, the back button — asks what is to become of what it
            holds, rather than losing it.
          </>
        ),
        aim: { role: 'button', name: 'Done' },
        done: (now) =>
          now.find({ role: 'dialog', name: 'New widget' }) === null &&
          now.find({ text: /not saved/ }) !== null,
        show: () => click({ role: 'button', name: 'Done' }),
      },
      {
        id: 'dash-arrange',
        title: 'Arrange it',
        body: (
          <>
            Each card has a handle at its left: drag it, or use the arrow keys, to move the widget
            along the board. Its right edge is dragged to make it wider or narrower, of the twelve
            columns the board is drawn in — the keys do that as well. The panel at the top of the
            card opens its settings, makes a second one of it, moves it earlier or later, and takes
            it away; a widget taken away may be put back until the draft is saved or thrown away.
            The name is changed where it stands: click it.
          </>
        ),
        aim: { role: 'button', name: 'Move Tools' },
      },
      {
        id: 'dash-save',
        title: 'Save it',
        body: (
          <>
            Press <b>Save</b>. The dialog says in words what will be done — a dashboard named The
            library is made, shared with nobody, with its widget — and <b>Show the SQL</b> opens the
            statement that will run, and the values it will be given. What is shown is what runs.
          </>
        ),
        aim: { role: 'button', name: 'Save', within: main },
        done: (now) => now.dialogOpen,
        show: () => click({ role: 'button', name: 'Save', within: main }),
      },
      {
        id: 'dash-make',
        title: 'Run it',
        body: (
          <>
            Press <b>Make</b>. PostgreSQL writes it as you, and the builder goes on at the
            dashboard's own address. Every save after this one changes the dashboard under the
            version it was read at, so one that another session saved meanwhile is not written over.
          </>
        ),
        aim: { role: 'button', name: 'Make', within: dialog },
        done: (now) => now.ran > 0 && !now.dialogOpen,
        show: () => click({ role: 'button', name: 'Save', within: main }),
      },
      {
        id: 'dash-view',
        title: 'Read it as a reader',
        body: (
          <>
            Press <b>View</b>. This is the dashboard as everyone who may read it is shown it: what
            it is called, what it is for, who made it and whom it is shared with, and its widgets on
            twelve columns, each as wide as it asks to be. The widgets draw themselves one at a
            time, so a dashboard of charts stays answerable while it is read.
          </>
        ),
        aim: { role: 'link', name: 'View' },
        done: isDashboard,
        show: () => click({ role: 'link', name: 'View' }),
      },
      {
        id: 'dash-reader',
        title: 'What a reader may do with it',
        body: (
          <>
            <b>Your filter</b> narrows the dashboard for you alone: choose a relation it is drawn
            from and hold its rows to conditions, and every widget of that relation shows the rows
            that answer them. It is kept with your settings, and written to no dashboard;{' '}
            <b>Give it up</b> takes it away. The panel at the top of a widget draws it as large as
            the page, and says how a chart is drawn — a choice of your own, kept as your filter is.{' '}
            <b>Copy</b> makes you a dashboard of your own from this one, shared with nobody until
            you say otherwise.
          </>
        ),
        aim: { role: 'button', name: /^Your filter/ },
      },
      {
        id: 'dash-edit',
        title: 'Change it',
        body: (
          <>
            Press <b>Edit</b> — its maker and an operator may. The builder opens on what is saved.
            The browser keeps a draft beside the dashboard meanwhile, so a page closed or loaded
            again mid-way finds it, and says so. <b>Discard changes</b> gives the draft up for what
            is saved, and <b>Remove</b> takes the dashboard away.
          </>
        ),
        aim: { role: 'link', name: 'Edit' },
        done: isBuilder,
        show: () => click({ role: 'link', name: 'Edit' }),
      },
      {
        id: 'dash-share',
        title: 'Share it',
        body: (
          <>
            Choose <b>members</b> in <b>Shared with</b>, press <b>Save</b> and run it: the dialog
            says it is shared with members, not nobody. Sam and Riley are members, and they may read
            every column this dashboard names, so it is shown to them — with their own rows, as
            their own PostgreSQL answers. A dashboard that named the replacement cost would not be
            shown to them at all.
          </>
        ),
        aim: { role: 'combobox', name: 'Shared with' },
        done: (now) => now.ran > 0 && !now.dialogOpen,
        show: () => click({ role: 'combobox', name: 'Shared with' }),
        hint: (
          <>
            Choose <b>members</b> in <b>Shared with</b>, press <b>Save</b>, then press the button
            that runs the statement.
          </>
        ),
      },
    ],
  },
  {
    id: 'model',
    title: 'The model behind it',
    summary: 'The administration, the rules in the database, roles, SQL and the workflow.',
    steps: [
      {
        id: 'admin',
        title: 'The administration',
        body: (
          <>
            Press your name, then <b>Admin</b>. The pane beside it groups what there is to
            administer: the server, who may reach it, and the model — each schema with its tables,
            views, routines, triggers and privileges.
          </>
        ),
        aim: account,
        done: (now) => now.path.startsWith('/admin'),
        show: () => click(account),
      },
      {
        id: 'schema',
        title: 'A schema, and what it holds',
        body: (
          <>
            The last group in the pane is the model: each schema, with what it holds. Open{' '}
            <b>Library</b>. The page lists its tables, and the pane counts its types, views,
            routines, triggers and grants — each a part of its own.
          </>
        ),
        aim: paneLink('Library'),
        done: (now) => isAt(now, '/admin/schemas/library'),
        show: () => go('/admin/schemas/library'),
      },
      {
        id: 'table',
        title: 'The model of one table',
        body: (
          <>
            Press <b>loans</b> in the list. A table's model opens over it: its columns, constraints,
            indexes, privileges, row security and triggers — all read from PostgreSQL, all
            changeable here, each change shown as SQL before it runs.
          </>
        ),
        aim: { role: 'link', name: 'loans', within: { role: 'main' } },
        done: (now) => isAt(now, '/admin/schemas/library') && now.search.get('table') === 'loans',
        show: () => go('/admin/schemas/library?table=loans'),
      },
      {
        id: 'policies',
        title: 'Why Sam sees less',
        body: (
          <>
            Press <b>Row security</b>. There is the policy that says a member sees the loans of
            their own row, and nothing else — one rule, which PostgreSQL judges on every read. Above
            it, two switches say whether row security is on at all, and whether the table's own
            owner is held to it too.
          </>
        ),
        aim: { role: 'tab', name: 'Row security' },
        // The part a drawer shows is its own: pressing a tab does not write it into the address,
        // so what says the step is done is the tab that is open.
        done: (now) =>
          now.search.get('table') === 'loans' && now.find(openTab('Row security')) !== null,
        show: () => {
          go('/admin/schemas/library?table=loans')
          then(() => click({ role: 'tab', name: 'Row security' }))
        },
      },
      {
        id: 'diagram',
        title: 'The diagram',
        body: (
          <>
            Close the table's drawer — the cross at its top — and open <b>Diagram</b> under the
            library. Each table is a card; each line is a foreign key, from the column that holds it
            to the column it points at. Double-click a table to open its model.
          </>
        ),
        aim: paneLink('Diagram'),
        done: (now) => isAt(now, '/admin/schemas/library/diagram'),
        show: () => go('/admin/schemas/library/diagram'),
      },
      {
        id: 'roles',
        title: 'People and groups',
        body: (
          <>
            Open <b>Roles</b> and choose <b>members</b>. A person is a role that signs in; a group
            is a role that holds rights for its members. Here is who is in the group, and what it
            holds on each table. As the librarian you may make a person and put them in a group —
            each as a statement you see first.
          </>
        ),
        aim: paneLink('Roles'),
        done: (now) => isAt(now, '/admin/roles') && now.search.get('role') === 'members',
        show: () => go('/admin/roles?role=members'),
      },
      {
        id: 'sql',
        title: 'The SQL page',
        body: (
          <>
            Open <b>SQL</b> from the menu under your name, and press <b>Run</b>. A statement runs as
            you, with your rights, so PostgreSQL refuses what you may not do. Try{' '}
            <code>SELECT name, shelf FROM library.tools ORDER BY name;</code>
          </>
        ),
        aim: { role: 'textbox', name: 'SQL' },
        done: (now) => now.find({ role: 'grid', name: /^Rows of statement/ }) !== null,
        show: () => go('/sql'),
      },
      {
        id: 'workflow',
        title: 'What the database does by itself',
        body: (
          <>
            Open <b>Workflow</b>. The library has one flow that starts by itself:{' '}
            <b>before insert on loans</b> — the trigger that gives a new loan its date due. The
            first column lists the flows there are to read, what needs attention first and each
            start once; the middle column draws what a flow leads to; the third says what one step
            is, what may be done to it, and what its runs said in full and how long each took.
            Taking a start away says first what depends on it.
          </>
        ),
        aim: { role: 'navigation', name: 'Flows' },
        done: (now) => isAt(now, '/workflow') && /loans/.test(now.search.get('flow') ?? ''),
        show: () => go(`/workflow?flow=${encodeURIComponent('trigger:library.loans:loans_due')}`),
        hint: (
          <>
            In the first column, under <b>Starts by itself</b>, press the flow that says{' '}
            <b>before insert on loans</b>.
          </>
        ),
      },
      {
        id: 'settings',
        title: 'Light and dark',
        body: (
          <>
            Press the button beside <b>Find…</b> in the header. The page is drawn in one of two
            schemes, and the choice is kept with your settings — in the database, where it is yours
            alone — so it is the same wherever you sign in. The same page chooses how a change to a
            row is saved: shown to you first, or written as you make it.
          </>
        ),
        aim: { role: 'button', name: /mode$/ },
        done: (now) => now.scheme !== null && now.scheme !== now.schemeBefore,
      },
      {
        id: 'end',
        title: 'That is the tour',
        body: (
          <>
            You have been round the interface: the data, the changes, what you may see, the
            dashboards you build, and the model behind it. There is more — saved layouts, CSV,
            stacks of cards, making tables and policies — in the user manual, and a bigger model to
            try it on in <a href="../campaigns/">the Campaigns example</a>.
          </>
        ),
      },
    ],
  },
]

export { chapters }

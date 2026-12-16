import type { Page } from '@playwright/test'
import { accessible, expect, press, rowsRead, test } from './fixtures.ts'

/**
 * The tutorial example: the tour is walked as a learner walks it, a chapter at a time, and
 * every step moves the tour on by the reader's own doing. What a step says, what it points
 * at and how it knows it is done are all that is checked here — so a step whose words no
 * longer match what the interface draws fails, rather than quietly waiting for ever.
 */

const coach = (page: Page) => page.locator('aside[aria-label="Tutorial"]')
const pane = (page: Page) => page.getByRole('navigation', { name: 'Pane' })
const today = () => new Date().toISOString().slice(0, 10)

/** The step the coach is on: the card says which of them it is showing. */
const step = (page: Page) => coach(page).getAttribute('data-step')

/**
 * Walks the steps there are actions for. Each action is what a learner does on that step,
 * and the tour must move on from it; where there is no action, the walk ends.
 */
async function walk(page: Page, actions: Record<string, () => Promise<unknown>>) {
  const seen: string[] = []
  for (let at = 0; at < 40; at++) {
    const now = (await step(page)) ?? ''
    // A step there is no action for is the next chapter's, or the cover: the walk ends there.
    const act = actions[now]
    if (!act) return seen
    if (seen.at(-1) !== now) seen.push(now)
    await act()
    await expect.poll(() => step(page), { timeout: 20_000 }).not.toBe(now)
  }
  return seen
}

/** Signs in as the librarian, and opens a chapter of the tour from its cover. */
async function begin(page: Page, chapter: string) {
  await page.goto('/')
  const chosen = page.getByRole('button', { name: /librarian@example\.com/ })
  await expect(chosen).toBeVisible()
  await chosen.click()
  await expect(page.getByRole('button', { name: /^Signed in as/ })).toBeVisible()
  await coach(page)
    .getByRole('button', { name: new RegExp(chapter) })
    .click()
}

test('the cover opens on a first visit, and closing the coach leaves a way back', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
  await expect(coach(page)).toContainText('Learn the interface')
  await expect(coach(page)).toContainText('six short chapters')

  // Closed, the coach is a button in the corner that says how far the tour has gone.
  await coach(page).getByRole('button', { name: 'Close the tutorial' }).click()
  const launcher = page.getByRole('button', { name: /^Tutorial · 0 of \d+$/ })
  await expect(launcher).toBeVisible()

  // And what was done is kept: the page loaded again is where it was left.
  await launcher.click()
  await coach(page).getByRole('button', { name: 'Start' }).click()
  await page.getByRole('button', { name: /librarian@example\.com/ }).click()
  await expect.poll(() => step(page)).toBe('frame')
  await page.reload()
  await expect.poll(() => step(page)).toBe('frame')
  await accessible(page)
})

test('the first chapter: signing in, the frame, the pane and the rows', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: /librarian@example\.com/ })).toBeVisible()
  await coach(page).getByRole('button', { name: 'Start' }).click()
  const seen = await walk(page, {
    'sign-in': () => page.getByRole('button', { name: /librarian@example\.com/ }).click(),
    frame: () => coach(page).getByRole('button', { name: 'Next' }).click(),
    pane: () => pane(page).getByRole('link', { name: 'Tools' }).click(),
    rows: () =>
      page
        .getByRole('grid', { name: 'Rows of tools' })
        .getByRole('columnheader', { name: 'Name' })
        .click(),
  })
  expect(seen).toEqual(['sign-in', 'frame', 'pane', 'rows'])
})

test('the second chapter: search, filter, the address and the palette', async ({ page }) => {
  await begin(page, 'Finding rows')
  // The chapter before leaves the reader on the tools; this chapter works on the same list.
  await page.goto('/#/data/library/tools')
  const seen = await walk(page, {
    search: () => page.getByRole('textbox', { name: 'Search' }).fill('drill'),
    filter: async () => {
      await page.getByRole('button', { name: /^Filter/ }).click()
      // Opening the filter does not finish the step: the condition is the reader's to make.
      await page.getByRole('combobox', { name: 'Column' }).click()
      await page.getByRole('option', { name: 'Category', exact: true }).click()
      // Category is held to four words: the value is chosen among them.
      await page.getByRole('combobox', { name: 'Value' }).click()
      await page.getByRole('option', { name: 'power', exact: true }).click()
    },
    address: async () => {
      await page.keyboard.press('Escape')
      await coach(page).getByRole('button', { name: 'Next' }).click()
    },
    palette: async () => {
      await page.getByRole('button', { name: /^Find/ }).click()
      // The palette's blurred ground is the highest layer Mantine draws: the coach is drawn
      // over it, so that the step about the palette is not hidden behind it, or taken from.
      const hidden = await page.evaluate(() => {
        const card = document.querySelector('aside[aria-label="Tutorial"]')!
        const box = card.getBoundingClientRect()
        const top = document.elementFromPoint(box.left + box.width / 2, box.top + 12)
        return !card.contains(top)
      })
      expect(hidden).toBe(false)
      await coach(page).click({ trial: true, position: { x: 12, y: 12 } })
    },
    'palette-go': async () => {
      await page.getByRole('textbox', { name: 'Find' }).fill('tools')
      await page.getByRole('dialog').getByText('Rows of library.tools').click()
    },
  })
  expect(seen).toEqual(['search', 'filter', 'address', 'palette', 'palette-go'])
  // The palette brings the reader back to the plain list of tools, which the next chapter works on.
  await expect(page).toHaveURL(/#\/data\/library\/tools$/)
})

test('the third chapter: a staged edit, its statements, a refusal and a mend', async ({ page }) => {
  await begin(page, 'Changing rows')
  const seen = await walk(page, {
    edit: async () => {
      await page.goto('/#/data/library/tools')
      await page.getByRole('gridcell', { name: 'A1', exact: true }).click()
      await page.keyboard.press('ControlOrMeta+A')
      await page.keyboard.type('A9')
      await page.keyboard.press('Enter')
    },
    review: () => page.getByRole('button', { name: 'Save changes…' }).click(),
    run: () => press(page),
    row: async () => {
      await page.goto('/#/data/library/tools')
      await page
        .getByRole('grid', { name: 'Rows of tools' })
        .getByRole('row', { name: /Stud finder/ })
        .getByRole('button', { name: /^Open row/ })
        .click()
    },
    form: () => coach(page).getByRole('button', { name: 'Next' }).click(),
    versions: () => coach(page).getByRole('button', { name: 'Next' }).click(),
    loan: async () => {
      await page.goto('/#/data/library/loans')
      await page
        .getByRole('grid', { name: 'Rows of loans' })
        .getByRole('row', { name: /Cordless drill/ })
        .getByRole('button', { name: /^Open row/ })
        .click()
    },
    refuse: async () => {
      await page.getByLabel('Returned on').fill('2020-01-01')
      await page.keyboard.press('Escape')
      await page.getByRole('button', { name: 'Save this row…' }).click()
      await press(page)
      await expect(page.getByRole('dialog').getByRole('alert')).toContainText('loans_dates_check')
    },
    mend: async () => {
      await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
      await page.getByLabel('Returned on').fill(today())
      await page.keyboard.press('Escape')
      await page.getByRole('button', { name: 'Save this row…' }).click()
      await press(page)
    },
  })
  expect(seen).toEqual([
    'edit',
    'review',
    'run',
    'row',
    'form',
    'versions',
    'loan',
    'refuse',
    'mend',
  ])
  // The shelf that was written.
  await page.goto('/#/data/library/tools')
  await expect(page.getByRole('gridcell', { name: 'A9', exact: true })).toBeVisible()
})

test('the fourth chapter: what a member sees, and what they do not', async ({ page }) => {
  await begin(page, 'What you can see')
  const seen = await walk(page, {
    who: () => coach(page).getByRole('button', { name: 'Next' }).click(),
    'sign-out': async () => {
      await page.getByRole('button', { name: /^Signed in as/ }).click()
      await page.getByRole('menuitem', { name: 'Sign out' }).click()
    },
    sam: () => page.getByRole('button', { name: /sam@example\.com/ }).click(),
    'sam-loans': () => pane(page).getByRole('link', { name: 'Loans' }).click(),
    'sam-tools': () => page.goto('/#/data/library/tools'),
    librarian: async () => {
      await page.getByRole('button', { name: /^Signed in as/ }).click()
      await page.getByRole('menuitem', { name: 'Sign out' }).click()
      await page.getByRole('button', { name: /librarian@example\.com/ }).click()
    },
  })
  expect(seen).toEqual(['who', 'sign-out', 'sam', 'sam-loans', 'sam-tools', 'librarian'])
})

test('a member is shown three loans, and no replacement cost', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /sam@example\.com/ }).click()
  await expect(page.getByRole('button', { name: /^Signed in as sam@example\.com/ })).toBeVisible()
  await page.goto('/#/data/library/loans')
  const loans = page.getByRole('grid', { name: 'Rows of loans' })
  await expect(rowsRead(loans)).toHaveCount(3) // Sam's three loans
  await expect(loans).not.toContainText('Riley Chen')

  // Tools is not in the pane for a member: they hold some of its columns, not the table.
  await expect(pane(page).getByRole('link', { name: 'Tools' })).toHaveCount(0)
  await page.goto('/#/data/library/tools')
  const tools = page.getByRole('grid', { name: 'Rows of tools' })
  await expect(tools.getByRole('columnheader', { name: 'Replacement cost' })).toHaveCount(0)
  await expect(rowsRead(tools)).toHaveCount(10)
})

test('the fifth chapter: a dashboard is made, read and shared', async ({ page }) => {
  await begin(page, 'Dashboards')
  const main = page.getByRole('main')
  const seen = await walk(page, {
    'dash-open': () => page.getByRole('banner').getByRole('link', { name: 'Dashboards' }).click(),
    'dash-new': () => page.getByRole('link', { name: 'New dashboard' }).click(),
    'dash-name': () => page.getByRole('textbox', { name: 'Name' }).fill('The library'),
    'dash-widget': () => page.getByRole('button', { name: 'Add widget' }).click(),
    'dash-stat': async () => {
      const sheet = page.getByRole('dialog', { name: 'New widget' })
      await sheet.getByRole('textbox', { name: 'Name' }).fill('Tools')
      await sheet.getByRole('combobox', { name: 'Kind' }).click()
      await page.getByRole('option', { name: 'Stat — what something comes to' }).click()
      await sheet.getByRole('combobox', { name: 'Schema' }).click()
      await page.getByRole('option', { name: 'Library', exact: true }).click()
      await sheet.getByRole('combobox', { name: 'Relation' }).click()
      await page.getByRole('option', { name: 'Tools', exact: true }).click()
      // A stat adds up at least one thing, and the first of them counts the rows.
      await sheet.getByRole('button', { name: 'Metric', exact: true }).click()
    },
    'dash-keep': () =>
      page
        .getByRole('dialog', { name: 'New widget' })
        .getByRole('button', { name: 'Done' })
        .click(),
    'dash-arrange': () => coach(page).getByRole('button', { name: 'Next' }).click(),
    'dash-save': () => main.getByRole('button', { name: 'Save', exact: true }).click(),
    'dash-make': () => press(page),
    'dash-view': () => page.getByRole('link', { name: 'View' }).click(),
    'dash-reader': () => coach(page).getByRole('button', { name: 'Next' }).click(),
    'dash-edit': () => page.getByRole('link', { name: 'Edit' }).click(),
    'dash-share': async () => {
      await page.getByRole('combobox', { name: 'Shared with' }).click()
      await page.getByRole('option', { name: 'members', exact: true }).click()
      await main.getByRole('button', { name: 'Save', exact: true }).click()
      await press(page)
    },
  })
  expect(seen).toEqual([
    'dash-open',
    'dash-new',
    'dash-name',
    'dash-widget',
    'dash-stat',
    'dash-keep',
    'dash-arrange',
    'dash-save',
    'dash-make',
    'dash-view',
    'dash-reader',
    'dash-edit',
    'dash-share',
  ])
  // The dashboard that was made, as its maker's own and shared with the members.
  await page.getByRole('link', { name: 'View' }).click()
  await expect(page.getByRole('heading', { name: 'The library', level: 1 })).toBeVisible()
  await expect(page.getByText('Made by librarian@example.com, shared with members')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Tools' })).toContainText('10')
  await accessible(page)
})

test('the sixth chapter: the administration, the model, roles, SQL and the workflow', async ({
  page,
}) => {
  await begin(page, 'The model behind it')
  const seen = await walk(page, {
    admin: async () => {
      await page.getByRole('button', { name: /^Signed in as/ }).click()
      await page.getByRole('menuitem', { name: 'Admin' }).click()
    },
    schema: () => pane(page).getByRole('link', { name: 'Library' }).click(),
    table: () => page.getByRole('main').getByRole('link', { name: 'loans', exact: true }).click(),
    policies: () => page.getByRole('tab', { name: 'Row security' }).click(),
    diagram: async () => {
      await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
      await pane(page).getByRole('link', { name: 'Diagram' }).click()
    },
    roles: () => page.goto('/#/admin/roles?role=members'),
    sql: async () => {
      await page.goto('/#/sql')
      await page.getByRole('button', { name: 'Run', exact: true }).click()
    },
    workflow: () =>
      page.goto(`/#/workflow?flow=${encodeURIComponent('trigger:library.loans:loans_due')}`),
    settings: () => page.getByRole('button', { name: /mode$/ }).click(),
    end: () => coach(page).getByRole('button', { name: 'Next' }).click(),
  })
  expect(seen).toEqual([
    'admin',
    'schema',
    'table',
    'policies',
    'diagram',
    'roles',
    'sql',
    'workflow',
    'settings',
    'end',
  ])
  // The last step is read and left: the cover says what was done.
  await expect(coach(page)).toContainText('You have done 10 of the 47 steps')
})

// The steps of the tour, by the chapter they are in: what the walks above expect to see.
const chapters = [
  ['First look', ['sign-in', 'frame', 'pane', 'rows']],
  ['Finding rows', ['search', 'filter', 'address', 'palette', 'palette-go']],
  ['Changing rows', ['edit', 'review', 'run', 'row', 'form', 'versions', 'loan', 'refuse', 'mend']],
  ['What you can see', ['who', 'sign-out', 'sam', 'sam-loans', 'sam-tools', 'librarian']],
  [
    'Dashboards',
    [
      'dash-open',
      'dash-new',
      'dash-name',
      'dash-widget',
      'dash-stat',
      'dash-keep',
      'dash-arrange',
      'dash-save',
      'dash-make',
      'dash-view',
      'dash-reader',
      'dash-edit',
      'dash-share',
    ],
  ],
  [
    'The model behind it',
    [
      'admin',
      'schema',
      'table',
      'policies',
      'diagram',
      'roles',
      'sql',
      'workflow',
      'settings',
      'end',
    ],
  ],
] as const

test('the coach is not left over a page it has moved away from', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /librarian@example\.com/ }).click()
  await expect(page.getByRole('button', { name: /^Signed in as/ })).toBeVisible()

  // A role's drawer is a dialog, and the coach sits clear of it.
  await page.goto('/#/admin/roles?role=members')
  await expect(page.getByRole('dialog')).toBeVisible()
  // With the dialog gone it is back at the side of the page, and not over the flows.
  await page.goto('/#/workflow')
  await expect(page.getByRole('navigation', { name: 'Flows' })).toBeVisible()
  const over = await page.evaluate(() => {
    const card = document.querySelector('.coach-card')!.getBoundingClientRect()
    const rail = document.querySelector('nav[aria-label="Flows"]')!.getBoundingClientRect()
    return !(
      rail.right < card.left ||
      rail.left > card.right ||
      rail.bottom < card.top ||
      rail.top > card.bottom
    )
  })
  expect(over).toBe(false)
})

test('the cover lists the six chapters, each with the count of its steps', async ({ page }) => {
  await page.goto('/')
  for (const [title, steps] of chapters) {
    const chapter = coach(page).getByRole('button', { name: new RegExp(`^${title} `) })
    await expect(chapter).toContainText(`0/${steps.length}`)
  }
})

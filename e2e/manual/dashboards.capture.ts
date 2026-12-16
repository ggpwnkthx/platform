import type { Page } from '@playwright/test'
import { expect, rowsRead, run, signIn } from '../fixtures.ts'
import { chapter, review, test } from './shoot.ts'

/**
 * The dashboards chapter: what a reader is shown of the dashboards they may see, and how one
 * is made, saved, arranged, narrowed and shared. The dashboards the pictures start from are
 * put in with one statement on the SQL page, as whoever makes them.
 */

const shot = chapter('dashboards')
const objectives = { schema: 'campaigns', table: 'objectives' }
const pane = (page: Page) => page.getByRole('navigation', { name: 'Pane' })
const main = (page: Page) => page.getByRole('main')
/** The builder's own Save: the dialog that runs a change has a button of that name too. */
const saveButton = (page: Page) => main(page).getByRole('button', { name: 'Save', exact: true })

/** A number of the commercial terms, which a viewer may not read. */
const terms = [
  {
    id: 'terms',
    name: 'What the objectives come to',
    kind: 'stat',
    relation: objectives,
    metrics: [{ column: 'budget', aggregate: 'sum' }, { aggregate: 'count' }],
  },
]

/** A number and a list, of columns every reader of the objectives may read. */
const owed = [
  {
    id: 'owed',
    name: 'Impressions owed',
    kind: 'stat',
    relation: objectives,
    metrics: [{ column: 'impressions_owed', aggregate: 'sum' }],
  },
  {
    id: 'list',
    name: 'Objectives',
    kind: 'table',
    relation: objectives,
    columns: [{ column: 'name' }, { column: 'impressions_owed' }],
    sort: [{ column: 'name' }],
  },
]

/** The same, with a chart of what the budgets come to for each objective, the largest first. */
const charted = [
  ...owed,
  {
    id: 'budgets',
    name: 'Budgets by objective',
    kind: 'bar',
    relation: objectives,
    category: { column: 'name' },
    metrics: [{ column: 'budget', aggregate: 'sum' }],
    sort: [{ metric: 0, descending: true }],
  },
]

/** Saves a dashboard as whoever is signed in, with one statement on the SQL page. */
async function save(page: Page, name: string, notes: string, shared: string, widgets: unknown[]) {
  const definition = JSON.stringify({ widgets })
  await page.goto('/#/sql')
  await page.getByRole('textbox', { name: 'SQL' }).click()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.insertText(
    `INSERT INTO platform.dashboards (name, notes, shared_with, definition)
     VALUES ('${name}', '${notes}', '${shared}', '${definition}')`
  )
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  await expect(page.getByText('1 rows changed')).toBeVisible()
}

test('the dashboards a reader may see, and one of them', async ({ page }) => {
  await signIn(page, 'alice@example.com', '/sql')
  await save(page, 'Northwind', 'What the objectives of Northwind come to.', 'planners', owed)
  await signIn(page, 'admin@example.com', '/sql')
  await save(page, 'What is owed', 'The objectives, and the impressions they owe.', 'public', owed)
  await save(page, 'The terms', 'What the budgets of the objectives come to.', 'public', terms)

  await signIn(page, 'alice@example.com', '/dashboards')
  await expect(page.getByRole('heading', { name: 'Dashboards', level: 1 })).toBeVisible()
  await expect(main(page).getByRole('link', { name: 'Northwind' })).toBeVisible()
  await expect(main(page).getByRole('link', { name: 'The terms' })).toBeVisible()
  await shot(page, '01-list')

  await main(page).getByRole('link', { name: 'What is owed' }).click()
  await expect(page.getByRole('heading', { name: 'What is owed', level: 1 })).toBeVisible()
  await expect(page.getByText('Made by admin@example.com, shared with public')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Impressions owed' })).toContainText('6,550,000')
  await expect(rowsRead(page.getByRole('grid', { name: 'Objectives' }))).toHaveCount(6)
  await shot(page, '02-dashboard')
})

test('what a viewer is shown of the same dashboards', async ({ page }) => {
  await signIn(page, 'admin@example.com', '/sql')
  await save(page, 'What is owed', 'The objectives, and the impressions they owe.', 'public', owed)
  await save(page, 'The terms', 'What the budgets of the objectives come to.', 'public', terms)

  await signIn(page, 'carol@example.com', '/dashboards')
  await expect(main(page).getByRole('link', { name: 'What is owed' })).toBeVisible()
  await expect(main(page).getByRole('link', { name: 'The terms' })).toHaveCount(0)
  await shot(page, '03-list-carol')

  await main(page).getByRole('link', { name: 'What is owed' }).click()
  // What she reads is what her own rows come to: three objectives, not the six of them all.
  await expect(page.getByRole('region', { name: 'Impressions owed' })).toContainText('2,300,000')
  await expect(rowsRead(page.getByRole('grid', { name: 'Objectives' }))).toHaveCount(3)
  await shot(page, '04-dashboard-carol')
})

test('making a dashboard in the builder', async ({ page }) => {
  await signIn(page, 'alice@example.com', '/dashboards')
  await page.getByRole('link', { name: 'New dashboard' }).click()
  await page.getByRole('textbox', { name: 'Name' }).fill('Northwind')
  await page
    .getByRole('textbox', { name: 'Notes' })
    .fill('What the objectives of Northwind come to.')
  await page.getByRole('combobox', { name: 'Shared with' }).click()
  await page.getByRole('option', { name: 'planners', exact: true }).click()
  await expect(saveButton(page)).toBeEnabled()
  // The choice is left: the picture is of the builder, and not of an open list.
  await page.getByRole('heading', { name: 'New dashboard' }).click()
  await shot(page, '05-builder-new')

  // A number: what the budgets of the objectives she may see come to. It is drawn in its
  // card as it is made.
  await page.getByRole('button', { name: 'Add widget' }).click()
  let sheet = page.getByRole('dialog', { name: 'New widget' })
  await sheet.getByRole('textbox', { name: 'Name' }).fill('What they come to')
  await sheet.getByRole('combobox', { name: 'Kind' }).click()
  await page.getByRole('option', { name: 'Stat — what something comes to' }).click()
  await sheet.getByRole('combobox', { name: 'Schema' }).click()
  await page.getByRole('option', { name: 'Campaigns', exact: true }).click()
  await sheet.getByRole('combobox', { name: 'Relation' }).click()
  await page.getByRole('option', { name: 'Objectives', exact: true }).click()
  await sheet.getByRole('button', { name: 'Metric', exact: true }).click()
  await sheet.getByRole('combobox', { name: 'Aggregate' }).click()
  await page.getByRole('option', { name: 'Sum', exact: true }).click()
  await sheet.getByRole('combobox', { name: 'Column' }).click()
  await page.getByRole('option', { name: 'Budget', exact: true }).click()
  await expect(page.getByRole('region', { name: 'What they come to' })).toContainText('87,562.50')
  await shot(page, '06-widget-drawer')
  await sheet.getByRole('button', { name: 'Done' }).click()

  // A chart: what the budgets come to for each objective, the largest first.
  await page.getByRole('button', { name: 'Add widget' }).click()
  sheet = page.getByRole('dialog', { name: 'New widget' })
  await sheet.getByRole('textbox', { name: 'Name' }).fill('Budgets by objective')
  await sheet.getByRole('combobox', { name: 'Kind' }).click()
  await page.getByRole('option', { name: 'Bar — a bar for each group' }).click()
  await sheet.getByRole('combobox', { name: 'Schema' }).click()
  await page.getByRole('option', { name: 'Campaigns', exact: true }).click()
  await sheet.getByRole('combobox', { name: 'Relation' }).click()
  await page.getByRole('option', { name: 'Objectives', exact: true }).click()
  await sheet.getByRole('button', { name: 'Metric', exact: true }).click()
  await sheet.getByRole('combobox', { name: 'Grouped by' }).click()
  await page.getByRole('option', { name: 'Name', exact: true }).click()
  await sheet.getByRole('combobox', { name: 'Aggregate' }).click()
  await page.getByRole('option', { name: 'Sum', exact: true }).click()
  await sheet.getByRole('combobox', { name: 'Column' }).click()
  await page.getByRole('option', { name: 'Budget', exact: true }).click()
  await sheet.getByRole('combobox', { name: 'Order by' }).click()
  await page.getByRole('option', { name: 'Sum of Budget', exact: true }).click()
  await sheet.getByRole('checkbox', { name: 'Descending' }).check()
  await sheet.getByRole('button', { name: 'Done' }).click()

  // The rows themselves, as a list shows them: they take the whole of the board.
  await page.getByRole('button', { name: 'Add widget' }).click()
  sheet = page.getByRole('dialog', { name: 'New widget' })
  await sheet.getByRole('textbox', { name: 'Name' }).fill('The objectives')
  await sheet.getByRole('combobox', { name: 'Schema' }).click()
  await page.getByRole('option', { name: 'Campaigns', exact: true }).click()
  await sheet.getByRole('combobox', { name: 'Relation' }).click()
  await page.getByRole('option', { name: 'Objectives', exact: true }).click()
  await sheet.getByRole('button', { name: 'Done' }).click()
  await expect(rowsRead(page.getByRole('grid', { name: 'The objectives' }))).toHaveCount(6)

  const chart = page
    .getByRole('region', { name: 'Budgets by objective' })
    .getByRole('img', { name: /^Bar chart/ })
  await expect(chart).toBeVisible()
  await expect(page.getByText('4 changes are not saved.')).toBeVisible()
  await page.getByRole('heading', { name: 'New dashboard' }).scrollIntoViewIfNeeded()
  await shot(page, '07-builder')

  // What may be done with a widget from its own panel.
  await page.getByRole('button', { name: 'What to do with What they come to' }).click()
  await expect(page.getByRole('button', { name: 'Duplicate What they come to' })).toBeVisible()
  await shot(page, '08-widget-panel')
  await page.keyboard.press('Escape')

  // Nothing is written until it is saved, and saving is a change like any other.
  await saveButton(page).click()
  await expect(page.getByLabel('What the change does')).toContainText(
    'A dashboard named Northwind is made, shared with planners.'
  )
  await review(page).getByRole('button', { name: 'Show the SQL' }).click()
  await shot(page, '09-review', { of: review(page) })
  await run(page, /INSERT INTO platform.dashboards/)
  await expect(saveButton(page)).toBeDisabled()

  await page.getByRole('link', { name: 'View' }).click()
  await expect(page.getByRole('heading', { name: 'Northwind', level: 1 })).toBeVisible()
  await expect(page.getByText('Made by alice@example.com, shared with planners')).toBeVisible()
  await shot(page, '10-dashboard')
})

test('a reader narrows a dashboard, and chooses how a chart is drawn', async ({ page }) => {
  await signIn(page, 'admin@example.com', '/sql')
  await save(
    page,
    'What is owed',
    'The objectives, and the impressions they owe.',
    'public',
    charted
  )

  await signIn(page, 'alice@example.com', '/dashboards')
  await main(page).getByRole('link', { name: 'What is owed' }).click()
  const grid = page.getByRole('grid', { name: 'Objectives' })
  await expect(rowsRead(grid)).toHaveCount(6)

  // She narrows the relation every widget of the dashboard is drawn from: the two
  // objectives of Quillon, of the six she may see.
  await page.getByRole('button', { name: 'Your filter', exact: true }).click()
  const sheet = page.getByRole('dialog', { name: 'Your filter' })
  await sheet.getByRole('button', { name: 'Narrow the rows' }).click()
  const filter = page.getByRole('dialog', { name: /^Narrow the rows/ })
  await filter.getByRole('combobox', { name: 'Column' }).click()
  await page.getByRole('option', { name: 'Name', exact: true }).click()
  await filter.getByRole('combobox', { name: 'Condition', exact: true }).click()
  await page.getByRole('option', { name: 'contains', exact: true }).click()
  await filter.getByRole('textbox', { name: 'Value' }).fill('Quillon')
  await shot(page, '11-your-filter')
  await page.keyboard.press('Escape')
  await sheet.getByRole('button', { name: 'Done' }).click()

  await expect(rowsRead(grid)).toHaveCount(2)
  await expect(page.getByText('Narrowed by your own filter: Objectives (1)')).toBeVisible()
  await shot(page, '12-narrowed')

  // How a chart is drawn is the reader's own choice, and the dashboard is not written to.
  const card = page.getByRole('region', { name: 'Budgets by objective' })
  await card.scrollIntoViewIfNeeded()
  await card.getByRole('button', { name: 'What to do with Budgets by objective' }).click()
  await expect(page.getByRole('checkbox', { name: 'Legend' })).toBeChecked()
  await shot(page, '13-chart-panel')
  await page.getByRole('button', { name: 'Full screen' }).click()
  await expect(page.getByRole('dialog').getByRole('img', { name: /^Bar chart/ })).toBeVisible()
  await shot(page, '14-full-screen')
  await page.keyboard.press('Escape')
})

test('a dashboard shared with a group, as a colleague is shown it', async ({ page }) => {
  await signIn(page, 'alice@example.com', '/sql')
  await save(page, 'Northwind', 'What the objectives of Northwind come to.', 'planners', owed)

  await signIn(page, 'bob@example.com', '/dashboards')
  const shared = pane(page).getByRole('region', { name: 'Shared with you' })
  await expect(shared.getByRole('link', { name: 'Northwind' })).toBeVisible()
  await shot(page, '15-shared-bob')
})

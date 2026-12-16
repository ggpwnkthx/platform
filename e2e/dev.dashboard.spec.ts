import type { Locator, Page } from '@playwright/test'
import { accessible, expect, rowsRead, run, signIn, test } from './fixtures.ts'

/**
 * The dashboards: the pages a person builds out of the tables they may read, and shares.
 * Two are saved with a statement on the SQL page, as the operator, so that each person is
 * shown what they may read of them; the builder is then worked as a person works it.
 */

const objectives = { schema: 'campaigns', table: 'objectives' }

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

/** Saves a dashboard as whoever is signed in, with one statement on the SQL page. */
async function save(page: Page, name: string, shared: string, widgets: unknown[]) {
  const definition = JSON.stringify({ widgets })
  await page.goto('/#/sql')
  await page.getByRole('textbox', { name: 'SQL' }).click()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.insertText(
    `INSERT INTO platform.dashboards (name, notes, shared_with, definition)
     VALUES ('${name}', 'Made by the operator.', '${shared}', '${definition}')`
  )
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  await expect(page.getByText('1 rows changed')).toBeVisible()
}

/** The widgets that are added to what a dashboard could hold before: saved as they are read. */
const newer = [
  {
    id: 'heat',
    name: 'Where the objectives are',
    kind: 'heatmap',
    relation: objectives,
    category: { column: 'currency' },
    series: { column: 'periodicity' },
    metrics: [{ aggregate: 'count' }],
  },
  {
    id: 'pivot',
    name: 'Budgets',
    kind: 'pivot',
    relation: objectives,
    category: { column: 'name' },
    series: { column: 'currency' },
    metrics: [{ column: 'budget', aggregate: 'sum' }],
    sort: [{ column: 'name' }],
  },
  {
    id: 'spread',
    name: 'Impressions',
    kind: 'histogram',
    relation: objectives,
    x: { column: 'impressions_owed' },
    buckets: 5,
  },
  {
    id: 'plot',
    name: 'Cost against reach',
    kind: 'scatter',
    relation: objectives,
    x: { column: 'cpm' },
    y: { column: 'budget' },
    label: { column: 'name' },
  },
  {
    id: 'stacked',
    name: 'Budgets by objective',
    kind: 'bar',
    relation: objectives,
    category: { column: 'name' },
    series: { column: 'currency' },
    metrics: [{ column: 'budget', aggregate: 'sum' }],
    stacked: true,
    horizontal: true,
  },
  {
    id: 'ring',
    name: 'Budgets by currency',
    kind: 'pie',
    relation: objectives,
    category: { column: 'currency' },
    metrics: [{ column: 'budget', aggregate: 'sum' }],
    donut: true,
  },
  {
    id: 'share',
    name: 'The Quillon share',
    kind: 'ratio',
    relation: objectives,
    metrics: [
      {
        aggregate: 'count',
        filter: {
          groups: [
            { any: false, conditions: [{ column: 'name', op: 'contains', value: 'Quillon' }] },
          ],
        },
      },
      { aggregate: 'count' },
    ],
  },
]

const pane = (page: Page) => page.getByRole('navigation', { name: 'Pane' })
const main = (page: Page) => page.getByRole('main')
/** The builder's own Save: the dialog that runs a change has a button of that name too. */
const saveButton = (page: Page) => main(page).getByRole('button', { name: 'Save', exact: true })

test('a dashboard is drawn from what its widgets ask, as the reader may read it', async ({
  page,
}) => {
  await signIn(page, 'admin@example.com', '/sql')
  await save(page, 'The terms', 'public', terms)
  await save(page, 'What is owed', 'public', owed)

  await signIn(page, 'alice@example.com', '/dashboards')
  await expect(page.getByRole('heading', { name: 'Dashboards', level: 1 })).toBeVisible()
  // The pane beside the page lists what she may see, under what it is to her.
  const shared = pane(page).getByRole('region', { name: 'Shared with you' })
  await expect(shared.getByRole('link', { name: 'The terms' })).toBeVisible()
  await expect(shared.getByRole('link', { name: 'What is owed' })).toBeVisible()
  await accessible(page)

  await main(page).getByRole('link', { name: 'The terms' }).click()
  await expect(page).toHaveURL(/#\/dashboards\/[0-9a-f-]{36}$/)
  await expect(page.getByRole('heading', { name: 'The terms', level: 1 })).toBeVisible()
  await expect(page.getByText('Made by admin@example.com, shared with public')).toBeVisible()
  // The six objectives she may see come to what they come to.
  const number = page.getByRole('region', { name: 'What the objectives come to' })
  await expect(number).toContainText('Sum of Budget')
  await expect(number).toContainText('87,562.50')
  await expect(number).toContainText('Rows')
  await expect(number).toContainText('6')
  await accessible(page)

  await pane(page).getByRole('link', { name: 'All' }).click()
  await main(page).getByRole('link', { name: 'What is owed' }).click()
  await expect(page.getByRole('region', { name: 'Impressions owed' })).toContainText('6,550,000')
  // The rows are a list like any other, and a row of a table opens its own page.
  const grid = page.getByRole('grid', { name: 'Objectives' })
  await expect(rowsRead(grid)).toHaveCount(6)
  await grid.getByRole('link', { name: 'Closets Portland remodel' }).click()
  await expect(page).toHaveURL(/#\/data\/campaigns\/objectives\/[0-9a-f-]{36}$/)
})

test('a reader is shown the dashboards whose columns they may read, and their own rows', async ({
  page,
}) => {
  await signIn(page, 'admin@example.com', '/sql')
  await save(page, 'The terms', 'public', terms)
  await save(page, 'What is owed', 'public', owed)

  await signIn(page, 'carol@example.com', '/dashboards')
  // She may not read the budget, so the dashboard that names it is not shown to her at all.
  await expect(main(page).getByRole('link', { name: 'What is owed' })).toBeVisible()
  await expect(main(page).getByRole('link', { name: 'The terms' })).toHaveCount(0)
  await expect(pane(page).getByRole('link', { name: 'The terms' })).toHaveCount(0)

  await main(page).getByRole('link', { name: 'What is owed' }).click()
  // What she reads is what her own rows come to: three objectives, not the six of them all.
  await expect(page.getByRole('region', { name: 'Impressions owed' })).toContainText('2,300,000')
  await expect(rowsRead(page.getByRole('grid', { name: 'Objectives' }))).toHaveCount(3)
  // The operator made it, so she is offered nothing to do with it.
  await expect(page.getByRole('link', { name: 'Edit' })).toHaveCount(0)
  await accessible(page)

  // One that is not there is not told from one that is not hers to read.
  await page.goto('/#/dashboards/00000000-0000-0000-0000-000000000000')
  await expect(
    page.getByText('This dashboard is not here, or it is not yours to read.')
  ).toBeVisible()
  await accessible(page)
})

test('a dashboard is made in the builder, widget by widget, and saved as shown statements', async ({
  page,
}) => {
  await signIn(page, 'alice@example.com', '/dashboards')
  await expect(
    page.getByText('No dashboards yet. Make one, or ask for one to be shared with you.')
  ).toBeVisible()
  await page.getByRole('link', { name: 'New dashboard' }).click()
  await expect(page).toHaveURL(/#\/dashboards\/new$/)
  // Nothing is asked of it yet, and nothing may be saved.
  await expect(saveButton(page)).toBeDisabled()
  await page.getByRole('textbox', { name: 'Name' }).fill('Northwind')
  await page.getByRole('textbox', { name: 'Notes' }).fill('What the objectives come to.')
  await page.getByRole('combobox', { name: 'Shared with' }).click()
  await page.getByRole('option', { name: 'planners', exact: true }).click()
  await saveButton(page).click()
  // It is made as the statement it is, and the builder goes on at the dashboard's own address.
  await run(page, /INSERT INTO platform.dashboards/)
  await expect(page).toHaveURL(/#\/dashboards\/[0-9a-f-]{36}\/edit$/)
  await expect(saveButton(page)).toBeDisabled()

  // A number: what the budgets of the objectives she may see come to.
  await page.getByRole('button', { name: 'Add widget' }).click()
  let sheet = page.getByRole('dialog', { name: 'New widget' })
  await sheet.getByRole('textbox', { name: 'Name' }).fill('What they come to')
  await sheet.getByRole('combobox', { name: 'Kind' }).click()
  await page.getByRole('option', { name: 'Stat — what something comes to' }).click()
  await sheet.getByRole('combobox', { name: 'Schema' }).click()
  await page.getByRole('option', { name: 'Campaigns', exact: true }).click()
  await sheet.getByRole('combobox', { name: 'Relation' }).click()
  await page.getByRole('option', { name: 'Objectives', exact: true }).click()
  // A widget with no metric is not one yet, and the sheet says so.
  await expect(sheet.getByText('A stat adds up at least one thing.')).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Done' })).toBeDisabled()
  await sheet.getByRole('button', { name: 'Metric' }).click()
  await sheet.getByRole('combobox', { name: 'Aggregate' }).click()
  await page.getByRole('option', { name: 'Sum', exact: true }).click()
  await sheet.getByRole('combobox', { name: 'Column' }).click()
  await page.getByRole('option', { name: 'Budget', exact: true }).click()
  await sheet.getByRole('button', { name: 'Done' }).click()
  // It is drawn as it would be, as she reads it.
  await expect(page.getByRole('region', { name: 'What they come to' })).toContainText('87,562.50')

  // A table: the objectives themselves, as a list shows them.
  await page.getByRole('button', { name: 'Add widget' }).click()
  sheet = page.getByRole('dialog', { name: 'New widget' })
  await sheet.getByRole('textbox', { name: 'Name' }).fill('The objectives')
  await sheet.getByRole('combobox', { name: 'Schema' }).click()
  await page.getByRole('option', { name: 'Campaigns', exact: true }).click()
  await sheet.getByRole('combobox', { name: 'Relation' }).click()
  await page.getByRole('option', { name: 'Objectives', exact: true }).click()
  await sheet.getByRole('button', { name: 'Done' }).click()
  await expect(rowsRead(page.getByRole('grid', { name: 'The objectives' }))).toHaveCount(6)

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
  await sheet.getByRole('button', { name: 'Metric' }).click()
  // A chart with no column to group by is not one yet.
  await expect(sheet.getByText('Choose the column the chart is grouped by.')).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Done' })).toBeDisabled()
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
  // It is drawn as one picture that says what it shows, in the colours of the theme.
  const chart = page
    .getByRole('region', { name: 'Budgets by objective' })
    .getByRole('img', { name: /^Bar chart/ })
  await expect(chart).toHaveAttribute(
    'aria-label',
    'Bar chart of Sum of Budget by Name: 6 groups. The largest is Quillon Furnishings Phoenix spring at 37,500.'
  )
  // One objective has no budget at all, and a sum of nothing is not a zero: it has no bar.
  await expect(chart.locator('.recharts-bar-rectangle')).toHaveCount(5)
  // The bar itself is the mark inside its place: the blue of the site's own theme.
  const fill = await chart
    .locator('.recharts-bar-rectangle path')
    .first()
    .evaluate((bar) => getComputedStyle(bar).fill)
  expect(fill).toBe('rgb(53, 127, 174)')

  // What was done is said in words, and run as the statement it is.
  await saveButton(page).click()
  await expect(page.getByLabel('What the change does')).toContainText(
    'The widget “What they come to” is added.'
  )
  await run(page, /UPDATE platform.dashboards/)
  await expect(saveButton(page)).toBeDisabled()
  await accessible(page)

  await page.getByRole('link', { name: 'View' }).click()
  await expect(page).toHaveURL(/#\/dashboards\/[0-9a-f-]{36}$/)
  await expect(page.getByRole('heading', { name: 'Northwind', level: 1 })).toBeVisible()
  await expect(page.getByText('Made by alice@example.com, shared with planners')).toBeVisible()
  await expect(page.getByRole('region', { name: 'What they come to' })).toContainText('87,562.50')
  await expect(rowsRead(page.getByRole('grid', { name: 'The objectives' }))).toHaveCount(6)
  await expect(
    page.getByRole('region', { name: 'Budgets by objective' }).locator('.recharts-bar-rectangle')
  ).toHaveCount(5)
  await accessible(page)
})

test('a dashboard is changed, shared and taken away as shown statements', async ({ page }) => {
  await signIn(page, 'alice@example.com', '/sql')
  await save(page, 'Northwind', 'planners', terms)

  // Bob is a planner, and is shown what is shared with the planners.
  await signIn(page, 'bob@example.com', '/dashboards')
  await expect(
    pane(page)
      .getByRole('region', { name: 'Shared with you' })
      .getByRole('link', { name: 'Northwind' })
  ).toBeVisible()

  // Its maker changes its name and takes the sharing away.
  await signIn(page, 'alice@example.com', '/dashboards')
  await pane(page).getByRole('link', { name: 'Northwind' }).click()
  await page.getByRole('link', { name: 'Edit' }).click()
  await expect(page).toHaveURL(/#\/dashboards\/[0-9a-f-]{36}\/edit$/)
  await page.getByRole('textbox', { name: 'Name' }).fill('Southwind')
  await page.getByRole('combobox', { name: 'Shared with' }).click()
  await page.getByRole('option', { name: 'Nobody — only its maker' }).click()
  await saveButton(page).click()
  await expect(page.getByLabel('What the change does')).toContainText(
    'It is named Southwind, not Northwind.'
  )
  await expect(page.getByLabel('What the change does')).toContainText(
    'It is shared with nobody, not planners.'
  )
  await run(page, /UPDATE platform.dashboards/)
  await expect(page.getByRole('heading', { name: 'Edit Southwind', level: 1 })).toBeVisible()

  // Bob is shown nothing of it now.
  await signIn(page, 'bob@example.com', '/dashboards')
  await expect(
    page.getByText('No dashboards yet. Make one, or ask for one to be shared with you.')
  ).toBeVisible()

  // And its maker takes it away.
  await signIn(page, 'alice@example.com', '/dashboards')
  await pane(page).getByRole('link', { name: 'Southwind' }).click()
  await page.getByRole('link', { name: 'Edit' }).click()
  await page.getByRole('button', { name: 'Remove', exact: true }).click()
  await run(page, /DELETE FROM platform.dashboards/)
  await expect(page).toHaveURL(/#\/dashboards$/)
  await expect(
    page.getByText('No dashboards yet. Make one, or ask for one to be shared with you.')
  ).toBeVisible()
})

test('a dashboard holds a card of words, which leads where it says', async ({ page }) => {
  // A card of words is drawn from no relation: it is shown to a reader who may read none
  // of the columns the other dashboard names.
  await signIn(page, 'admin@example.com', '/sql')
  await save(page, 'The terms', 'public', terms)
  await save(page, 'A note', 'public', [
    {
      id: 'note',
      name: 'What this shows',
      kind: 'text',
      body: 'The objectives of the contracts, and what they come to.\n\nAsk the planners for more.',
      link: { label: 'The objectives', relation: objectives },
    },
  ])

  await signIn(page, 'carol@example.com', '/dashboards')
  await expect(main(page).getByRole('link', { name: 'The terms' })).toHaveCount(0)
  await main(page).getByRole('link', { name: 'A note' }).click()
  const note = page.getByRole('region', { name: 'What this shows' })
  await expect(note).toContainText('The objectives of the contracts, and what they come to.')
  await expect(note).toContainText('Ask the planners for more.')
  await note.getByRole('link', { name: 'The objectives' }).click()
  await expect(page).toHaveURL(/#\/data\/campaigns\/objectives$/)
})

test('the newer widgets are drawn as they would be', async ({ page }) => {
  await signIn(page, 'admin@example.com', '/sql')
  await save(page, 'Everything', 'public', newer)

  await signIn(page, 'alice@example.com', '/dashboards')
  await main(page).getByRole('link', { name: 'Everything' }).click()

  // A heatmap: a shade for each currency and each schedule, and the number in the cell.
  const heat = page.getByRole('table', { name: 'Rows by Currency and Periodicity' })
  await expect(heat).toBeVisible()
  await expect(heat.getByRole('columnheader', { name: '0 0 * * 1' })).toBeVisible()
  // A pivot table: the groups as rows, the series as columns, and the whole of each.
  const pivot = page.getByRole('table', { name: 'Sum of Budget by Name and Currency' })
  await expect(pivot.getByRole('rowheader', { name: 'Total' })).toBeVisible()
  await expect(pivot).toContainText('87,562.50')
  // A histogram: five buckets between the fewest impressions owed and the most.
  await expect(
    page.getByRole('img', {
      name: 'Histogram of Impressions owed in 5 buckets, from 300,000 to 3,000,000. The fullest is 300,000 – 840,000 with 4 rows.',
    })
  ).toBeVisible()
  // A scatter plot: a point for each objective that has both of its numbers.
  await expect(
    page.getByRole('img', { name: 'Scatter plot of Budget by CPM: 5 points.' })
  ).toBeVisible()
  // A bar chart that is stacked and drawn across.
  await expect(
    page.getByRole('img', {
      name: /^Bar chart of Sum of Budget by Name, split by Currency: \d+ groups\..*The marks are drawn across and stacked\.$/,
    })
  ).toBeVisible()
  // A pie drawn as a ring, with the whole of it in the middle.
  await expect(
    page.getByRole('img', {
      name: /^Donut chart of Sum of Budget by Currency: \d+ groups\..*The whole is 87,562\.5\.$/,
    })
  ).toBeVisible()
  // A ratio: one number as a share of another, each of the rows it is narrowed to.
  const share = page.getByRole('region', { name: 'The Quillon share' })
  await expect(share).toContainText('Rows where Name contains Quillon, as a share of Rows')
  await expect(share).toContainText('33%')
  await expect(share).toContainText('2 of 6')
  await accessible(page)
})

test('the newer widgets are made in the builder, and saved as shown statements', async ({
  page,
}) => {
  await signIn(page, 'alice@example.com', '/dashboards')
  await page.getByRole('link', { name: 'New dashboard' }).click()
  await page.getByRole('textbox', { name: 'Name' }).fill('Northwind')
  await saveButton(page).click()
  await run(page, /INSERT INTO platform.dashboards/)
  await expect(page).toHaveURL(/#\/dashboards\/[0-9a-f-]{36}\/edit$/)

  const add = async (name: string, kind: string) => {
    await page.getByRole('button', { name: 'Add widget' }).click()
    const sheet = page.getByRole('dialog', { name: 'New widget' })
    await sheet.getByRole('textbox', { name: 'Name' }).fill(name)
    await sheet.getByRole('combobox', { name: 'Kind' }).click()
    await page.getByRole('option', { name: kind, exact: true }).click()
    return sheet
  }
  const objectivesIn = async (sheet: Locator) => {
    await sheet.getByRole('combobox', { name: 'Schema' }).click()
    await page.getByRole('option', { name: 'Campaigns', exact: true }).click()
    await sheet.getByRole('combobox', { name: 'Relation' }).click()
    await page.getByRole('option', { name: 'Objectives', exact: true }).click()
  }
  const sumOfBudget = async (sheet: Locator, at = 0) => {
    await sheet.getByRole('button', { name: 'Metric', exact: true }).click()
    await sheet.getByRole('combobox', { name: 'Aggregate' }).nth(at).click()
    await page.getByRole('option', { name: 'Sum', exact: true }).click()
    await sheet.getByRole('combobox', { name: 'Column' }).nth(at).click()
    await page.getByRole('option', { name: 'Budget', exact: true }).click()
  }

  // A card of words, that leads to the rows it is about.
  let sheet = await add('What this shows', 'Text — words, and a link')
  await sheet.getByRole('textbox', { name: 'What it says' }).fill('What the objectives come to.')
  await sheet.getByRole('combobox', { name: 'Leads to' }).click()
  await page.getByRole('option', { name: 'A relation', exact: true }).click()
  await objectivesIn(sheet)
  await sheet.getByRole('textbox', { name: 'Link text' }).fill('The objectives')
  await sheet.getByRole('button', { name: 'Done' }).click()
  const note = page.getByRole('region', { name: 'What this shows' })
  await expect(note).toContainText('What the objectives come to.')
  await expect(note.getByRole('link', { name: 'The objectives' })).toBeVisible()

  // A progress: what the budgets come to, against a target.
  sheet = await add('Toward the target', 'Progress — how near a target it is')
  await objectivesIn(sheet)
  await sumOfBudget(sheet)
  // A progress with no target is not one yet.
  await expect(sheet.getByText('Set the target it is measured against.')).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Done' })).toBeDisabled()
  await sheet.getByRole('textbox', { name: 'Target' }).fill('100000')
  await sheet.getByRole('button', { name: 'Done' }).click()
  const progress = page.getByRole('region', { name: 'Toward the target' })
  await expect(progress).toContainText('88% of 100,000')
  await expect(progress.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '88')

  // A KPI row: several numbers, side by side.
  sheet = await add('The numbers', 'KPI row — several numbers, each of its own rows')
  await objectivesIn(sheet)
  await sumOfBudget(sheet)
  await sheet.getByRole('button', { name: 'Metric', exact: true }).click()
  await sheet.getByRole('button', { name: 'Done' }).click()
  const kpis = page.getByRole('region', { name: 'The numbers' })
  await expect(kpis).toContainText('Sum of Budget')
  await expect(kpis).toContainText('87,562.50')
  await expect(kpis).toContainText('Rows')
  await expect(kpis).toContainText('6')

  // A change: what the objectives come to today, against the same stretch of the day before.
  sheet = await add('Started today', 'Change — this period against the one before')
  await objectivesIn(sheet)
  await sheet.getByRole('button', { name: 'Metric', exact: true }).click()
  await expect(
    sheet.getByText('Choose the column that says when a row belongs to a period.')
  ).toBeVisible()
  await sheet.getByRole('combobox', { name: 'Since' }).click()
  await page.getByRole('option', { name: 'Starts at', exact: true }).click()
  await sheet.getByRole('combobox', { name: 'Period' }).click()
  await page.getByRole('option', { name: 'Day', exact: true }).click()
  await sheet.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('region', { name: 'Started today' })).toContainText(
    'Nothing in this day or the day before.'
  )

  // The newest rows, one line each.
  sheet = await add('The newest', 'Recent — the newest rows, one line each')
  await objectivesIn(sheet)
  await sheet.getByRole('combobox', { name: 'Newest first by' }).click()
  await page.getByRole('option', { name: 'Starts at', exact: true }).click()
  await sheet.getByRole('combobox', { name: 'Each row named by' }).click()
  await page.getByRole('option', { name: 'Name', exact: true }).click()
  await sheet.getByRole('button', { name: 'Done' }).click()
  const newest = page.getByRole('region', { name: 'The newest' }).getByRole('listitem')
  await expect(newest).toHaveCount(6)
  await expect(newest.first()).toContainText('Tumbleweed trade-in test')
  await expect(newest.first()).toContainText('next week')

  // A stat with a line behind its number.
  sheet = await add('What they come to', 'Stat — what something comes to')
  await objectivesIn(sheet)
  await sumOfBudget(sheet)
  await sheet.getByRole('combobox', { name: 'A line behind the number' }).click()
  await page.getByRole('option', { name: 'Starts at', exact: true }).click()
  await sheet.getByRole('button', { name: 'Done' }).click()
  await expect(
    page
      .getByRole('region', { name: 'What they come to' })
      .getByRole('img', { name: /^Sum of Budget by month, the last \d+:/ })
  ).toBeVisible()

  await saveButton(page).click()
  await expect(page.getByLabel('What the change does')).toContainText(
    'The widget “The newest” is added.'
  )
  await run(page, /UPDATE platform.dashboards/)
  await expect(saveButton(page)).toBeDisabled()
  await page.getByRole('link', { name: 'View' }).click()
  await expect(page.getByRole('region', { name: 'The newest' }).getByRole('listitem')).toHaveCount(
    6
  )
  await accessible(page)
})

test('a reader chooses how a chart is drawn, and the dashboard is not changed', async ({
  page,
}) => {
  await signIn(page, 'admin@example.com', '/sql')
  await save(page, 'Everything', 'public', newer)

  await signIn(page, 'alice@example.com', '/dashboards')
  await main(page).getByRole('link', { name: 'Everything' }).click()
  const chart = page.getByRole('region', { name: 'Budgets by objective' })
  await expect(chart.locator('.recharts-legend-wrapper')).toBeVisible()
  const menu = () => chart.getByRole('button', { name: 'What to do with Budgets by objective' })

  // The card's menu says how it is drawn, and a reader may choose otherwise.
  await menu().click()
  const legend = page.getByRole('checkbox', { name: 'Legend' })
  await expect(legend).toBeChecked()
  await legend.click()
  await expect(legend).not.toBeChecked()
  await page.keyboard.press('Escape')
  await expect(chart.locator('.recharts-legend-wrapper')).toHaveCount(0)

  // The choice is the reader's own: it is kept with their settings, in the database, and
  // the dashboard is not written to. Signing in again is what a reader does on another
  // browser, and the choice is there.
  await signIn(page, 'alice@example.com', '/dashboards')
  await main(page).getByRole('link', { name: 'Everything' }).click()
  await expect(chart.getByRole('img', { name: /^Bar chart/ })).toBeVisible()
  await expect(chart.locator('.recharts-legend-wrapper')).toHaveCount(0)
  // And it may be given back.
  await menu().click()
  await page.getByRole('button', { name: 'As the dashboard has it' }).click()
  await expect(chart.locator('.recharts-legend-wrapper')).toBeVisible()

  // A widget is drawn as large as the page, and Escape closes it.
  await menu().click()
  await page.getByRole('button', { name: 'Full screen' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('img', { name: /^Bar chart/ })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  // The pointer rests off the charts, so that no tip is drawn under it while the page is read.
  await page.mouse.move(2, 2)
  await accessible(page)
})

test('the builder keeps a draft across a reload, and duplicates or takes a widget away', async ({
  page,
}) => {
  await signIn(page, 'alice@example.com', '/dashboards')
  await page.getByRole('link', { name: 'New dashboard' }).click()
  await page.getByRole('textbox', { name: 'Name' }).fill('Northwind')
  await saveButton(page).click()
  await run(page, /INSERT INTO platform.dashboards/)
  await expect(page).toHaveURL(/#\/dashboards\/[0-9a-f-]{36}\/edit$/)

  await page.getByRole('button', { name: 'Add widget' }).click()
  const sheet = page.getByRole('dialog', { name: 'New widget' })
  await sheet.getByRole('textbox', { name: 'Name' }).fill('What they come to')
  await sheet.getByRole('combobox', { name: 'Kind' }).click()
  await page.getByRole('option', { name: 'Stat — what something comes to' }).click()
  await sheet.getByRole('combobox', { name: 'Schema' }).click()
  await page.getByRole('option', { name: 'Campaigns', exact: true }).click()
  await sheet.getByRole('combobox', { name: 'Relation' }).click()
  await page.getByRole('option', { name: 'Objectives', exact: true }).click()
  await sheet.getByRole('button', { name: 'Metric' }).click()
  await sheet.getByRole('combobox', { name: 'Aggregate' }).click()
  await page.getByRole('option', { name: 'Sum', exact: true }).click()
  await sheet.getByRole('combobox', { name: 'Column' }).click()
  await page.getByRole('option', { name: 'Budget', exact: true }).click()
  await sheet.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('region', { name: 'What they come to' })).toContainText('87,562.50')

  // The card's menu makes a second one of it, and takes the second away again.
  await page.getByRole('button', { name: 'What to do with What they come to' }).click()
  await page.getByRole('button', { name: 'Duplicate What they come to' }).click()
  await expect(page.getByRole('region', { name: 'What they come to (copy)' })).toContainText(
    '87,562.50'
  )
  await page.getByRole('button', { name: 'What to do with What they come to (copy)' }).click()
  await page.getByRole('button', { name: 'Remove What they come to (copy)' }).click()
  await expect(page.getByRole('region', { name: 'What they come to (copy)' })).toHaveCount(0)
  await expect(page.getByText('1 change is not saved.')).toBeVisible()

  // Nothing is written until it is saved, and the page is loaded again: the draft is here.
  await page.reload()
  await expect(page.getByText('Your unsaved changes are here')).toBeVisible()
  await expect(page.getByRole('region', { name: 'What they come to' })).toContainText('87,562.50')

  // Thrown away, it is kept no longer.
  await page.getByRole('button', { name: 'Discard changes' }).click()
  await expect(page.getByRole('region', { name: 'What they come to' })).toHaveCount(0)
  await page.reload()
  await expect(page.getByText('Your unsaved changes are here')).toHaveCount(0)
  await accessible(page)
})

test('a dashboard is copied as a shown statement, and the copy is the reader’s own', async ({
  page,
}) => {
  await signIn(page, 'admin@example.com', '/sql')
  await save(page, 'What is owed', 'public', owed)

  await signIn(page, 'alice@example.com', '/dashboards')
  await main(page).getByRole('link', { name: 'What is owed' }).click()
  // She did not make it, so she is offered no way to change it — and one to copy it.
  await expect(page.getByRole('link', { name: 'Edit' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Copy', exact: true }).click()
  await expect(page.getByLabel('What the change does')).toContainText(
    'A dashboard named What is owed (copy) is made, shared with nobody.'
  )
  await run(page, /INSERT INTO platform.dashboards/)
  // She is taken to the builder of her own copy, which is drawn as the original was.
  await expect(page).toHaveURL(/#\/dashboards\/[0-9a-f-]{36}\/edit$/)
  await expect(
    page.getByRole('heading', { name: 'Edit What is owed (copy)', level: 1 })
  ).toBeVisible()
  await expect(page.getByRole('region', { name: 'Impressions owed' })).toContainText('6,550,000')
  await accessible(page)
})

test('the builder arranges widgets by hand, renames one where it stands, and shows a widget as it is made', async ({
  page,
}) => {
  await signIn(page, 'alice@example.com', '/dashboards')
  await page.getByRole('link', { name: 'New dashboard' }).click()
  await page.getByRole('textbox', { name: 'Name' }).fill('Northwind')
  await saveButton(page).click()
  await run(page, /INSERT INTO platform.dashboards/)
  await expect(page).toHaveURL(/#\/dashboards\/[0-9a-f-]{36}\/edit$/)

  /** The widgets of the board, in the order they stand, by what they are called. */
  const standing = () =>
    page
      .locator('.dashboard-board > .dashboard-cell > section')
      .evaluateAll((cells) => cells.map((cell) => cell.getAttribute('aria-label')))
  /** How wide a widget is drawn, of the twelve columns of the board. */
  const widthOf = async (name: string) =>
    Number(
      await page
        .getByRole('region', { name })
        .locator('xpath=ancestor::div[contains(@class, "dashboard-cell")]')
        .evaluate((cell) => getComputedStyle(cell).getPropertyValue('--dashboard-span'))
    )

  // A number: what the budgets of the objectives she may see come to. It is drawn in its
  // card as it is made, and is in the draft only once it is done.
  await page.getByRole('button', { name: 'Add widget' }).click()
  let sheet = page.getByRole('dialog', { name: 'New widget' })
  await sheet.getByRole('textbox', { name: 'Name' }).fill('What they come to')
  await sheet.getByRole('combobox', { name: 'Kind' }).click()
  await page.getByRole('option', { name: 'Stat — what something comes to' }).click()
  await sheet.getByRole('combobox', { name: 'Schema' }).click()
  await page.getByRole('option', { name: 'Campaigns', exact: true }).click()
  // Half a relation is nothing to read yet, and the card says so.
  await expect(page.getByText('Choose the relation this widget is drawn from.')).toBeVisible()
  await sheet.getByRole('combobox', { name: 'Relation' }).click()
  await page.getByRole('option', { name: 'Objectives', exact: true }).click()
  await sheet.getByRole('button', { name: 'Metric', exact: true }).click()
  await sheet.getByRole('combobox', { name: 'Aggregate' }).click()
  await page.getByRole('option', { name: 'Sum', exact: true }).click()
  await sheet.getByRole('combobox', { name: 'Column' }).click()
  await page.getByRole('option', { name: 'Budget', exact: true }).click()
  await expect(page.getByRole('region', { name: 'What they come to' })).toContainText('87,562.50')
  await expect(page.getByText('Nothing to save.')).toBeVisible()
  await sheet.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByText('1 change is not saved.')).toBeVisible()

  // And the rows themselves.
  await page.getByRole('button', { name: 'Add widget' }).click()
  sheet = page.getByRole('dialog', { name: 'New widget' })
  await sheet.getByRole('textbox', { name: 'Name' }).fill('The objectives')
  await sheet.getByRole('combobox', { name: 'Schema' }).click()
  await page.getByRole('option', { name: 'Campaigns', exact: true }).click()
  await sheet.getByRole('combobox', { name: 'Relation' }).click()
  await page.getByRole('option', { name: 'Objectives', exact: true }).click()
  await sheet.getByRole('button', { name: 'Done' }).click()
  expect(await standing()).toEqual(['What they come to', 'The objectives'])

  // A widget is dragged by its handle to where the other one stands.
  const handle = await page
    .getByRole('button', { name: 'Move The objectives', exact: true })
    .boundingBox()
  const over = await page.getByRole('region', { name: 'What they come to' }).boundingBox()
  await page.mouse.move(handle!.x + handle!.width / 2, handle!.y + handle!.height / 2)
  await page.mouse.down()
  await page.mouse.move(over!.x + over!.width / 2, over!.y + over!.height / 2, { steps: 12 })
  await page.mouse.up()
  expect(await standing()).toEqual(['The objectives', 'What they come to'])

  // And the keys do what the pointer does: the handle takes them for the place it stands in.
  await page.getByRole('button', { name: 'Move The objectives', exact: true }).focus()
  await page.keyboard.press('ArrowRight')
  expect(await standing()).toEqual(['What they come to', 'The objectives'])

  // Its edge makes it as wide as the column the pointer is over.
  expect(await widthOf('What they come to')).toBe(4)
  const edge = await page
    .getByRole('button', { name: 'Change the width of What they come to', exact: true })
    .boundingBox()
  const board = await page.locator('.dashboard-board').boundingBox()
  await page.mouse.move(edge!.x + edge!.width / 2, edge!.y + edge!.height / 2)
  await page.mouse.down()
  await page.mouse.move(board!.x + board!.width * 0.75, edge!.y + edge!.height / 2, { steps: 12 })
  await page.mouse.up()
  expect(await widthOf('What they come to')).toBe(9)
  // And the keys: one column at a time, and Home and End for the whole of the board.
  await page
    .getByRole('button', { name: 'Change the width of What they come to', exact: true })
    .focus()
  await page.keyboard.press('ArrowLeft')
  expect(await widthOf('What they come to')).toBe(8)

  // A widget is renamed where it stands, and Escape leaves the name as it was.
  await page.getByRole('button', { name: 'Rename What they come to' }).click()
  const name = page.getByRole('textbox', { name: 'The name of What they come to' })
  await name.fill('What the budgets come to')
  await name.press('Enter')
  await expect(page.getByRole('region', { name: 'What the budgets come to' })).toBeVisible()
  await page.getByRole('button', { name: 'Rename What the budgets come to' }).click()
  await page.getByRole('textbox', { name: 'The name of What the budgets come to' }).fill('Nothing')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('region', { name: 'What the budgets come to' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Nothing' })).toHaveCount(0)

  // A widget taken out of the draft may be put back, until the draft is saved or thrown away.
  await page.getByRole('button', { name: 'What to do with The objectives' }).click()
  await page.getByRole('button', { name: 'Remove The objectives' }).click()
  await expect(page.getByRole('region', { name: 'The objectives' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Put it back' }).click()
  await expect(page.getByRole('region', { name: 'The objectives' })).toBeVisible()

  // What was done is said in words, and run as the statement it is.
  await saveButton(page).click()
  await expect(page.getByLabel('What the change does')).toContainText(
    'The widget “What the budgets come to” is added.'
  )
  await run(page, /UPDATE platform.dashboards/)
  await expect(saveButton(page)).toBeDisabled()
  await page.getByRole('link', { name: 'View' }).click()
  // What was arranged by hand is what was saved: the widgets, in their order, and their widths.
  expect(await standing()).toEqual(['What the budgets come to', 'The objectives'])
  expect(await widthOf('What the budgets come to')).toBe(8)
  await accessible(page)
})

test('the builder says nothing of a draft not begun, and does not lose what a drawer holds', async ({
  page,
}) => {
  await signIn(page, 'alice@example.com', '/dashboards')
  await page.getByRole('link', { name: 'New dashboard' }).click()
  // Nothing has been done to it yet: nothing is said to be wrong with it, nothing is
  // counted as not saved, and there is nothing to throw away.
  await expect(page.getByText('Name the dashboard.')).toHaveCount(0)
  await expect(page.getByText('Nothing to save.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Discard changes' })).toBeDisabled()
  await expect(saveButton(page)).toBeDisabled()
  await accessible(page)

  /** A stat of what the budgets come to, made as far as the drawer is given. */
  const stat = async (sheet: Locator, name: string) => {
    await sheet.getByRole('textbox', { name: 'Name' }).fill(name)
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
  }

  // A widget made, and Escape: the drawer is not closed over what it holds. It asks what
  // is to become of it, and says nothing is wrong with a widget that is not begun.
  await page.getByRole('button', { name: 'Add widget' }).click()
  let sheet = page.getByRole('dialog', { name: 'New widget' })
  await expect(sheet.getByText('Name the widget.')).toHaveCount(0)
  await stat(sheet, 'What they come to')
  await page.keyboard.press('Escape')
  const ask = page.getByRole('dialog', { name: 'Keep the new widget?' })
  await expect(ask).toBeVisible()
  // Staying leaves the drawer as it was.
  await page.keyboard.press('Escape')
  await expect(ask).toHaveCount(0)
  await expect(sheet.getByRole('textbox', { name: 'Name' })).toHaveValue('What they come to')
  // And keeping it adds the widget to the board, as Done would.
  await page.keyboard.press('Escape')
  await ask.getByRole('button', { name: 'Keep it' }).click()
  await expect(sheet).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'What they come to' })).toContainText('87,562.50')
  // What is not saved is counted as it will be said: the dashboard, and the widget it is made with.
  await expect(page.getByText('2 changes are not saved.')).toBeVisible()
  // The dashboard is not named, and now that something has been begun it says so.
  await expect(page.getByText('Name the dashboard.')).toBeVisible()

  // What may not be kept says why, and is thrown away only when it is asked to be.
  await page.getByRole('button', { name: 'Add widget' }).click()
  sheet = page.getByRole('dialog', { name: 'New widget' })
  await sheet.getByRole('textbox', { name: 'Name' }).fill('Half made')
  await page.keyboard.press('Escape')
  await expect(ask.getByText('Choose the relation the widget is drawn from.')).toBeVisible()
  await expect(ask.getByRole('button', { name: 'Keep it' })).toBeDisabled()
  await ask.getByRole('button', { name: 'Throw it away' }).click()
  await expect(page.getByRole('region', { name: 'Half made' })).toHaveCount(0)

  // What is done with the drawer stays at its foot, on a window that shows little of it.
  await page.setViewportSize({ width: 1280, height: 600 })
  await page.getByRole('button', { name: 'Add widget' }).click()
  sheet = page.getByRole('dialog', { name: 'New widget' })
  await sheet.getByRole('combobox', { name: 'Kind' }).click()
  await page.getByRole('option', { name: 'Bar — a bar for each group' }).click()
  await sheet.getByRole('combobox', { name: 'Schema' }).click()
  await page.getByRole('option', { name: 'Campaigns', exact: true }).click()
  await sheet.getByRole('combobox', { name: 'Relation' }).click()
  await page.getByRole('option', { name: 'Objectives', exact: true }).click()
  await expect(sheet.getByRole('button', { name: 'Done' })).toBeInViewport()
  await expect(sheet.getByRole('button', { name: 'Cancel' })).toBeInViewport()
  await sheet.getByRole('button', { name: 'Cancel' }).click()
  await ask.getByRole('button', { name: 'Throw it away' }).click()
  await page.setViewportSize({ width: 1400, height: 900 })

  // The back button leaves the builder; with changes in the drawer of a widget that is in
  // the draft it asks first, and what is kept is in the draft the browser keeps.
  await page.getByRole('button', { name: 'What to do with What they come to' }).click()
  await page.getByRole('button', { name: 'Change What they come to' }).click()
  sheet = page.getByRole('dialog', { name: 'Widget settings' })
  await sheet.getByRole('textbox', { name: 'Name' }).fill('The budgets')
  await page.goBack()
  const again = page.getByRole('dialog', { name: 'Keep the changes to “What they come to”?' })
  await expect(again).toBeVisible()
  await again.getByRole('button', { name: 'Keep it' }).click()
  await expect(page).toHaveURL(/#\/dashboards$/)
  await page.getByRole('link', { name: 'New dashboard' }).click()
  await expect(page.getByText('Your unsaved changes are here')).toBeVisible()
  await expect(page.getByRole('region', { name: 'The budgets' })).toContainText('87,562.50')
  await accessible(page)
})

test('a reader narrows a dashboard with a filter of their own, and the dashboard is not changed', async ({
  page,
}) => {
  await signIn(page, 'admin@example.com', '/sql')
  await save(page, 'What is owed', 'public', owed)

  await signIn(page, 'alice@example.com', '/dashboards')
  await main(page).getByRole('link', { name: 'What is owed' }).click()
  const number = page.getByRole('region', { name: 'Impressions owed' })
  const grid = page.getByRole('grid', { name: 'Objectives' })
  await expect(number).toContainText('6,550,000')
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
  await page.keyboard.press('Escape')
  await sheet.getByRole('button', { name: 'Done' }).click()

  await expect(rowsRead(grid)).toHaveCount(2)
  await expect(number).toContainText('3,800,000')
  await expect(page.getByText('Narrowed by your own filter: Objectives (1)')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Your filter (1)' })).toBeVisible()
  await accessible(page)

  // The choice is the reader's own: it is kept with their settings, in the database, and
  // the dashboard is not written to. Signing in again is what a reader does on another
  // browser, and the choice is there.
  await signIn(page, 'alice@example.com', '/dashboards')
  await main(page).getByRole('link', { name: 'What is owed' }).click()
  await expect(rowsRead(page.getByRole('grid', { name: 'Objectives' }))).toHaveCount(2)
  await expect(page.getByRole('region', { name: 'Impressions owed' })).toContainText('3,800,000')

  // And it may be given up.
  await page.getByRole('button', { name: 'Give it up' }).click()
  await expect(rowsRead(page.getByRole('grid', { name: 'Objectives' }))).toHaveCount(6)
  await expect(page.getByRole('region', { name: 'Impressions owed' })).toContainText('6,550,000')
  await accessible(page)
})

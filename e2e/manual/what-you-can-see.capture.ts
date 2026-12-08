import { expect, signIn } from '../fixtures.ts'
import { chapter, test } from './shoot.ts'

const shot = chapter('what-you-can-see')
/** The pane, where the tables are listed. */
const pane = { x: 0, y: 56, width: 260, height: 420 }

test('the same rows, as alice and as bob', async ({ page }) => {
  await signIn(page, 'alice@example.com', '/data/campaigns/advertisers')
  const grid = page.getByRole('grid', { name: 'Rows of advertisers' })
  await expect(grid.getByRole('row')).toHaveCount(6)
  await shot(page, '01-advertisers-alice')
  await signIn(page, 'bob@example.com', '/data/campaigns/advertisers')
  await expect(grid.getByRole('row')).toHaveCount(4)
  await expect(grid).toContainText('Red Mesa Mattress Ventures')
  await shot(page, '02-advertisers-bob')
})

test('the same table, as a planner and as a viewer', async ({ page }) => {
  await signIn(page, 'alice@example.com', '/data/campaigns/objectives')
  const grid = page.getByRole('grid', { name: 'Rows of objectives' })
  await expect(grid.getByRole('columnheader', { name: 'CPM' })).toBeVisible()
  await expect(grid.getByRole('row')).toHaveCount(7)
  await shot(page, '03-objectives-alice')
  await signIn(page, 'carol@example.com', '/data/campaigns/objectives')
  await expect(grid).toContainText('Hollis holiday appliance run')
  await expect(grid.getByRole('row')).toHaveCount(4)
  await expect(grid.getByRole('columnheader', { name: 'CPM' })).toHaveCount(0)
  await shot(page, '04-objectives-carol')

  // Carol's form: what she may read, and nothing she may write.
  await grid
    .getByRole('row', { name: /Hollis holiday appliance run/ })
    .getByRole('button', { name: /Open row/ })
    .click()
  await expect(page.getByLabel('Name')).toHaveValue('Hollis holiday appliance run')
  await expect(page.getByLabel('Name')).toBeDisabled()
  await shot(page, '05-row-form-carol', { mask: [page.getByLabel('Starts at')] })

  // Carol's pane lists no Objectives: she may read only some of its columns.
  await page.getByRole('link', { name: 'Back to the rows' }).click()
  await expect(grid).toBeVisible()
  await shot(page, '06-pane-carol', { clip: pane })
})

test('a view, and a table with no rows for you', async ({ page }) => {
  await signIn(page, 'carol@example.com', '/data/campaigns/objective_overview')
  await expect(page.getByText('permission denied for view objective_overview')).toBeVisible()
  await shot(page, '07-view-refused-carol')
  await page.goto('/#/data/measurement/matchbacks')
  await expect(page.getByText('No rows here')).toBeVisible()
  await expect(page.getByText('0 rows', { exact: true })).toBeVisible()
  await shot(page, '08-no-rows-carol')
})

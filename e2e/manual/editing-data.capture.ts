import { expect, press, run, signIn } from '../fixtures.ts'
import { chapter, review, test } from './shoot.ts'

const shot = chapter('editing-data')

test('editing in the grid', async ({ page }) => {
  await signIn(page, 'alice@example.com', '/data/campaigns/contracts')
  const cell = page.getByRole('gridcell', { name: 'Spring push in Phoenix and Portland.' })
  await cell.click()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.type('Spring and summer push in Phoenix and Portland.')
  await shot(page, '01-edit-cell')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('status').filter({ hasText: 'One row is changed' })).toBeVisible()
  await shot(page, '02-staged-change')
  await page.getByRole('button', { name: 'Save changes…' }).click()
  await review(page).getByRole('button', { name: 'Show the SQL' }).click()
  await expect(review(page)).toContainText('UPDATE "campaigns"."contracts"')
  await shot(page, '03-review-statements', { of: review(page) })
  await run(page, /UPDATE "campaigns"\."contracts" SET "notes" = \$1/)
  await expect(
    page.getByRole('gridcell', { name: 'Spring and summer push in Phoenix and Portland.' })
  ).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: 'not yet written' })).toHaveCount(0)
  await shot(page, '04-written')

  // Choose rows, and remove them.
  const grid = page.getByRole('grid', { name: 'Rows of contracts' })
  await grid
    .getByRole('row', { name: /NW-2026-021/ })
    .getByRole('checkbox')
    .check()
  await expect(page.getByText('1 chosen')).toBeVisible()
  await shot(page, '05-chosen-rows')
  await page.getByRole('button', { name: 'Remove them' }).click()
  await expect(review(page)).toContainText('DELETE FROM "campaigns"."contracts"')
  await shot(page, '06-remove-review', { of: review(page) })
  await review(page).getByRole('button', { name: 'Cancel' }).click()
  await page.getByRole('button', { name: 'Forget the choice' }).click()
})

test('the row form', async ({ page }) => {
  await signIn(page, 'alice@example.com', '/data/campaigns/objectives')
  await page
    .getByRole('row', { name: /Quillon Furnishings Portland trail/ })
    .getByRole('button', { name: /Open row/ })
    .click()
  await expect(page.getByLabel('Name')).toHaveValue('Quillon Furnishings Portland trail')
  await expect(page.getByText('What stands on it')).toBeVisible()
  const startsAt = page.getByLabel('Starts at')
  await shot(page, '07-row-form', { mask: [startsAt] })
  await page.getByLabel('Name').fill('Quillon Furnishings Portland trail, spring')
  await page.getByRole('button', { name: 'Save this row…' }).click()
  await review(page).getByRole('button', { name: 'Show the SQL' }).click()
  await expect(review(page)).toContainText('UPDATE "campaigns"."objectives"')
  await shot(page, '08-row-form-review', { of: review(page) })
  await run(page, /UPDATE "campaigns"\."objectives" SET "name" = \$1/)
})

test('a new row, its picker, and a refusal', async ({ page }) => {
  await signIn(page, 'alice@example.com', '/data/campaigns/contracts/new')
  await page.getByLabel('Label').fill('NW-2026-099 Winter')
  await page.getByRole('combobox', { name: 'Tenants' }).click()
  await expect(page.getByRole('option', { name: 'Northwind West', exact: true })).toBeVisible()
  await shot(page, '09-new-row-picker')
  await page.getByRole('option', { name: 'Northwind', exact: true }).click()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Make this row…' }).click()
  await review(page).getByRole('button', { name: 'Show the SQL' }).click()
  await expect(review(page)).toContainText('INSERT INTO "campaigns"."contracts"')
  await shot(page, '10-new-row-review', { of: review(page) })
  await run(page, /WITH new_row AS \(INSERT INTO "campaigns"\."contracts"/)
  await expect(page.getByRole('grid', { name: 'Rows of contracts' })).toContainText(
    'NW-2026-099 Winter'
  )
  await shot(page, '11-new-row-written')

  // A contract with no tenant: PostgreSQL refuses it when it runs.
  await page.getByRole('button', { name: 'New row' }).click()
  await page.getByLabel('Label').fill('Orphan')
  await page.getByRole('button', { name: 'Make this row…' }).click()
  await press(page)
  const refusal = review(page).getByRole('alert')
  await expect(refusal).toContainText('A contract needs at least one tenant')
  await shot(page, '12-refused', { of: review(page) })
})

test('a JSON field', async ({ page }) => {
  await signIn(page, 'alice@example.com', '/data/audiences/audiences')
  await page
    .getByRole('row', { name: /Quillon Furnishings store visitors/ })
    .getByRole('button', { name: /Open row/ })
    .click()
  const json = page.getByLabel('Data filter')
  await expect(json).toBeVisible()
  await json.scrollIntoViewIfNeeded()
  await shot(page, '13-json-field')
})

test('moving a card on the kanban', async ({ page }) => {
  await signIn(page, 'alice@example.com', '/data/campaigns/contract_contacts')
  await page.getByText('Kanban', { exact: true }).click()
  await page.getByRole('combobox', { name: 'Group by' }).click()
  await page.getByRole('option', { name: 'Duty', exact: true }).click()
  await expect(page.getByRole('button', { name: /^Open / })).toHaveCount(5)
  await page.getByRole('button', { name: 'Move' }).first().click()
  await expect(page.getByRole('menuitem', { name: 'designer' })).toBeVisible()
  await shot(page, '14-kanban-move')
  await page.getByRole('menuitem', { name: 'designer' }).click()
  await expect(review(page)).toContainText('UPDATE "campaigns"."contract_contacts"')
  await shot(page, '15-kanban-move-review', { of: review(page) })
})

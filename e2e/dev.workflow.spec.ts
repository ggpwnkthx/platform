import { accessible, expect, run, signIn, test } from './fixtures.ts'

/**
 * The workflow page as a place to build: what may be made, what is not wired yet, and the
 * statements a build comes to before it runs.
 */
test('the Build tab says what may be made and what is not wired yet', async ({ page }) => {
  await signIn(page, 'admin@example.com', '/workflow')
  await page.getByRole('tab', { name: 'Build' }).click()
  await expect(page.getByRole('heading', { name: 'What to build' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Build trigger' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Build declaration' })).toBeVisible()
  // The example runs PostgreSQL in the page, which schedules nothing: no job is offered.
  await expect(page.getByRole('button', { name: 'Build job' })).toHaveCount(0)
  // A routine nothing is known of is offered a declaration.
  const gaps = page.getByRole('table', { name: 'Not wired yet' })
  await expect(gaps.getByRole('row', { name: /Say what .* touches/ }).first()).toBeVisible()
  await accessible(page)
})

test('a trigger is built from a table, shown as statements, and drawn when it runs', async ({
  page,
}) => {
  await signIn(page, 'admin@example.com', '/workflow')
  // The table's panel offers what may be made from it.
  await page.locator('.workflow-card', { hasText: 'audience_tags' }).first().click()
  await page.getByRole('button', { name: 'Fire a trigger on it' }).click()
  const sheet = page.getByRole('dialog', { name: 'Build trigger' })
  await expect(sheet).toBeVisible()
  // The form is filled with the table it was opened from.
  await expect(sheet.getByRole('combobox', { name: 'On the table' })).toHaveValue(
    'audiences.audience_tags'
  )
  await sheet.getByLabel('Name').fill('stamped')
  await sheet.getByRole('combobox', { name: 'Function' }).click()
  await page.getByRole('option', { name: 'audiences.place_tag()' }).click()
  await sheet.getByRole('button', { name: 'Review statements' }).click()
  await run(page, /CREATE TRIGGER "stamped" BEFORE INSERT ON "audiences"\."audience_tags"/)
  // It is drawn: the trigger is a node of the graph.
  await expect(page.locator('.workflow-card', { hasText: 'stamped' })).toBeVisible()
})

test('dragging from a routine to a table declares what it touches', async ({ page }) => {
  await signIn(page, 'admin@example.com', '/workflow')
  const from = page.locator('.workflow-card', { hasText: 'price_objective' }).first()
  const to = page.locator('.workflow-card', { hasText: 'objectives' }).first()
  const out = await from.locator('.workflow-handle.out').boundingBox()
  const into = await to.locator('.workflow-handle.in').boundingBox()
  expect(out).not.toBeNull()
  expect(into).not.toBeNull()
  await page.mouse.move(out!.x + out!.width / 2, out!.y + out!.height / 2)
  await page.mouse.down()
  await page.mouse.move(into!.x + into!.width / 2, into!.y + into!.height / 2, { steps: 12 })
  await page.mouse.up()
  // The pair says what the link would be, and the form is filled with it.
  const sheet = page.getByRole('dialog', { name: 'Build declaration' })
  await expect(sheet).toBeVisible()
  await expect(sheet.getByRole('combobox', { name: 'The routine' })).toHaveValue(
    'campaigns.price_objective()'
  )
  await expect(sheet.getByRole('combobox', { name: 'What it touches' })).toHaveValue(
    'campaigns.objectives'
  )
  await sheet.getByRole('button', { name: 'Review statements' }).click()
  await run(page, /INSERT INTO platform\.workflow_edges/)
  // The routine's panel now shows what was declared for it.
  await page.locator('.workflow-card', { hasText: 'price_objective' }).first().click()
  await expect(page.getByText('reads campaigns.objectives')).toBeVisible()
})

test('a gap is built from the Build tab, with the routine already named', async ({ page }) => {
  await signIn(page, 'admin@example.com', '/workflow')
  await page.getByRole('tab', { name: 'Build' }).click()
  const row = page
    .getByRole('table', { name: 'Not wired yet' })
    .getByRole('row', { name: /Say what contract_is_claimable touches/ })
  await row.getByRole('button', { name: 'Build', exact: true }).click()
  const sheet = page.getByRole('dialog', { name: 'Build declaration' })
  await expect(sheet.getByRole('combobox', { name: 'The routine' })).toHaveValue(
    'campaigns.contract_is_claimable(uuid)'
  )
})

test('a card may be moved, and the drawing saved holds where it was left', async ({ page }) => {
  await signIn(page, 'admin@example.com', '/workflow')
  const card = page.locator('.workflow-card', { hasText: 'audience_tags' }).first()
  const before = await card.boundingBox()
  expect(before).not.toBeNull()
  await page.mouse.move(before!.x + 60, before!.y + 12)
  await page.mouse.down()
  await page.mouse.move(before!.x + 260, before!.y + 132, { steps: 10 })
  await page.mouse.up()
  // Moving a card does not open it: the pointer was a drag, and not a click.
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const after = await card.boundingBox()
  expect(after!.x).toBeGreaterThan(before!.x + 100)
  // And the drawing that is saved is the one the cards were left in.
  await page.getByLabel('Save this drawing as').fill('mine')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('dialog').getByLabel('Values')).toContainText(
    'relation:audiences.audience_tags'
  )
})

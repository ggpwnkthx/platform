import type { Page } from '@playwright/test'
import { accessible, expect, run, signIn, test } from './fixtures.ts'

/** Narrows the graph to what is named so, and what it touches: the cards are then in sight. */
async function find(page: Page, name: string) {
  await page.getByLabel('Find on the map').fill(name)
  // The cards are laid out again, a moment later: they are in sight once they are still.
  const first = page.locator('.workflow-card').first()
  let last = ''
  await expect
    .poll(async () => {
      const now = JSON.stringify(await first.boundingBox())
      const still = now === last
      last = now
      return still
    })
    .toBe(true)
}

/** The map of the workflow, as the address names it. */
const map = '/workflow?tab=map'
/** The flows of the workflow, where the page starts. */
const flows = '/workflow'
/** The details of one step, beside the steps it is of. */
const details = (page: Page) => page.getByRole('complementary', { name: 'Details' })
/** The flows there are to read, beside the steps of one of them. */
const rail = (page: Page) => page.getByRole('navigation', { name: 'Flows' })
/** Waits for the cards of a drawing to be laid out and still, as a search or a flow narrows them. */
async function settled(page: Page) {
  const first = page.locator('.workflow-card').first()
  let last = ''
  await expect
    .poll(async () => {
      const now = JSON.stringify(await first.boundingBox())
      const still = now === last
      last = now
      return still
    })
    .toBe(true)
}

/**
 * The page starts with the flows: what starts by itself, the routines nothing starts, and
 * the steps of the one that is open — with one button for everything that may be made.
 */
test('the page starts with the flows, and one button for what may be made', async ({ page }) => {
  await signIn(page, 'admin@example.com', flows)
  await expect(page.getByRole('tab', { name: 'Flows' })).toHaveAttribute('aria-selected', 'true')
  // A trigger is a flow, said as the sentence it starts with.
  const place = rail(page).getByRole('button', { name: /before insert on audience_tags/ })
  await expect(place).toContainText('place')
  // Two triggers of one name, on two tables, are each a flow of their own table.
  await expect(rail(page).getByRole('button', { name: /keeps_a_tenant/ })).toHaveCount(2)
  await expect(rail(page).getByRole('button', { name: /after insert on contracts/ })).toBeVisible()
  await expect(
    rail(page).getByRole('button', { name: /after delete or update on contract_tenants/ })
  ).toBeVisible()
  // A routine nothing is known to start is a flow of its own, and is said to be short of something.
  const unstarted = rail(page).getByRole('region', { name: 'Nothing starts these' })
  await expect(unstarted.getByRole('button', { name: /boundary_of/ })).toBeVisible()
  await expect(unstarted.getByRole('button', { name: /boundary_of/ })).toContainText('to set up')
  await accessible(page)
  // One button offers everything that may be made, and says what may not.
  await page.getByRole('button', { name: 'New', exact: true }).click()
  const sheet = page.getByRole('dialog', { name: 'Add to the workflow' })
  await expect(sheet.getByRole('button', { name: 'Trigger', exact: true })).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Manual link', exact: true })).toBeVisible()
  // The example runs PostgreSQL in the page, which schedules nothing: no job is offered.
  await expect(sheet.getByRole('button', { name: 'Scheduled job' })).toHaveCount(0)
  await expect(sheet.getByText('Not available to you here: scheduled job.')).toBeVisible()
})

test('a flow is read as its steps, and a step’s details open beside them', async ({ page }) => {
  await signIn(page, 'admin@example.com', flows)
  await rail(page)
    .getByRole('button', { name: /before insert on audience_tags/ })
    .click()
  await settled(page)
  // The trigger, the table it is on and the function it runs: the steps of that flow.
  const cards = page.locator('.workflow-card')
  await expect(cards).toHaveCount(3)
  await expect(page.getByRole('heading', { name: 'place', level: 2, exact: true })).toBeVisible()
  await expect(page.getByText('Starts before insert on audience_tags · 2 steps')).toBeVisible()
  // The details of a step are beside the steps, and each thing it names is a way to that step.
  await page.locator('.workflow-card', { hasText: 'audience_tags' }).first().click()
  await expect(
    details(page).getByRole('heading', { name: 'table audiences.audience_tags' })
  ).toBeVisible()
  const usedBy = details(page).getByRole('table', { name: 'Used by' })
  await expect(usedBy.getByRole('row', { name: /fires trigger place/ })).toBeVisible()
  await usedBy.getByRole('button', { name: 'trigger place' }).click()
  await expect(
    details(page).getByRole('heading', { name: 'trigger audiences.audience_tags: place' })
  ).toBeVisible()
  await accessible(page)
})

test('a step offers what may follow it, and the form is filled in from it', async ({ page }) => {
  await signIn(page, 'admin@example.com', flows)
  await rail(page)
    .getByRole('button', { name: /before insert on audience_tags/ })
    .click()
  await settled(page)
  await page.getByRole('button', { name: 'Add a step after audience_tags' }).click()
  // What may follow a table: a trigger on it, a routine that uses it, a view over it, a
  // publication of it — and nothing that is only for a routine.
  const sheet = page.getByRole('dialog', { name: 'Add after audience_tags' })
  await expect(sheet.getByRole('button', { name: 'Trigger', exact: true })).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'View', exact: true })).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Manual link', exact: true })).toHaveCount(0)
  await sheet.getByRole('button', { name: 'Trigger', exact: true }).click()
  const form = page.getByRole('dialog', { name: 'New trigger' })
  await expect(form.getByRole('combobox', { name: 'Table' })).toHaveValue('audiences.audience_tags')
  await form.getByLabel('Name').fill('stamped')
  await form.getByRole('combobox', { name: 'Function' }).click()
  await page.getByRole('option', { name: 'audiences.place_tag()' }).click()
  await form.getByRole('button', { name: 'Review SQL' }).click()
  await run(page, /CREATE TRIGGER "stamped" BEFORE INSERT ON "audiences"\."audience_tags"/)
  // What was made starts a flow of its own, and is in the list of them.
  await expect(rail(page).getByRole('button', { name: /stamped/ })).toBeVisible()
})

test('the head of a flow does to what starts it', async ({ page }) => {
  await signIn(page, 'admin@example.com', flows)
  await rail(page)
    .getByRole('button', { name: /before insert on audience_tags/ })
    .click()
  await settled(page)
  // The trigger that starts the flow is switched off from the flow's own head.
  await page.getByRole('button', { name: 'Disable', exact: true }).click()
  await run(page, /ALTER TABLE "audiences"\."audience_tags" DISABLE TRIGGER "place"/)
  await expect(
    rail(page).getByRole('button', { name: /before insert on audience_tags/ })
  ).toContainText('disabled')
})

test('dragging from a routine to a table declares what it touches', async ({ page }) => {
  await signIn(page, 'admin@example.com', map)
  await find(page, 'objective')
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
  const sheet = page.getByRole('dialog', { name: 'New manual link' })
  await expect(sheet).toBeVisible()
  await expect(sheet.getByRole('combobox', { name: 'Function or procedure' })).toHaveValue(
    'campaigns.price_objective()'
  )
  await expect(sheet.getByRole('combobox', { name: 'Uses' })).toHaveValue('campaigns.objectives')
  await sheet.getByRole('button', { name: 'Review SQL' }).click()
  await run(page, /INSERT INTO platform\.workflow_edges/)
  // The routine's details now show what was declared for it.
  await page.locator('.workflow-card', { hasText: 'price_objective' }).first().click()
  await expect(details(page).getByText('reads campaigns.objectives')).toBeVisible()
})

test('what a routine nothing starts is short of opens its form with the routine named', async ({
  page,
}) => {
  await signIn(page, 'admin@example.com', flows)
  await rail(page)
    .getByRole('region', { name: 'Nothing starts these' })
    .getByRole('button', { name: /boundary_of/ })
    .click()
  await settled(page)
  await details(page).getByRole('button', { name: 'Set up' }).first().click()
  const sheet = page.getByRole('dialog', { name: 'New manual link' })
  await expect(sheet.getByRole('combobox', { name: 'Function or procedure' })).toHaveValue(
    /^places\.boundary_of\(/
  )
})

test('a card may be moved, and the drawing saved holds where it was left', async ({ page }) => {
  await signIn(page, 'admin@example.com', map)
  await find(page, 'audience_tags')
  const card = page.locator('.workflow-card', { hasText: 'audience_tags' }).first()
  await expect(card).toBeVisible()
  const before = await card.boundingBox()
  expect(before).not.toBeNull()
  await page.mouse.move(before!.x + 60, before!.y + 12)
  await page.mouse.down()
  await page.mouse.move(before!.x + 260, before!.y + 132, { steps: 10 })
  await page.mouse.up()
  // Moving a card does not open it: the pointer was a drag, and not a click.
  await expect(details(page)).toHaveCount(0)
  const after = await card.boundingBox()
  expect(after!.x).toBeGreaterThan(before!.x + 100)
  // And the drawing that is saved is the one the cards were left in.
  await page.getByRole('button', { name: 'Save layout as…' }).click()
  await page.getByLabel('Layout name').fill('mine')
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await expect(page.getByRole('dialog').getByLabel('Values')).toContainText(
    'relation:audiences.audience_tags'
  )
})

test('the map draws what is connected, and the rest by name or all at once', async ({ page }) => {
  await signIn(page, 'admin@example.com', map)
  const cards = page.locator('.workflow-card')
  await expect(cards.first()).toBeVisible()
  // What a routine's body reads is drawn without being asked for.
  await expect(page.getByText(/^\d+ of \d+ shown$/)).toBeVisible()
  const wired = await cards.count()
  // A table that touches nothing is not drawn until everything is asked for.
  await page.getByRole('switch', { name: /Show unconnected \(\d+\)/ }).check({ force: true })
  await expect.poll(() => cards.count()).toBeGreaterThan(wired)
  // A name draws what is named so, and what it touches.
  await find(page, 'audience_tags')
  await expect(cards).toHaveCount(4)
  // A card's details say what it touches in words, and each is a way to that card.
  await page.locator('.workflow-card', { hasText: 'audience_labels' }).first().click()
  const links = details(page).getByRole('table', { name: 'Uses', exact: true })
  await expect(
    links.getByRole('row', { name: /reads table audience_tags known to PostgreSQL/ })
  ).toBeVisible()
  await links.getByRole('button', { name: 'table audience_tags' }).click()
  await expect(
    details(page).getByRole('heading', { name: 'table audiences.audience_tags' })
  ).toBeVisible()
  await accessible(page)
})

test('a schema narrows the map to what is in it, and what that touches', async ({ page }) => {
  await signIn(page, 'admin@example.com', map)
  await expect(page.locator('.workflow-card', { hasText: 'audience_tags' }).first()).toBeVisible()
  await page.getByRole('combobox', { name: 'Schema' }).click()
  await page.getByRole('option', { name: 'places', exact: true }).click()
  await expect(page.locator('.workflow-card', { hasText: 'geoframes' }).first()).toBeVisible()
  await expect(page.locator('.workflow-card', { hasText: 'audience_tags' })).toHaveCount(0)
})

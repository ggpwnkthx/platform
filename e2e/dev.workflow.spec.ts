import type { Page } from '@playwright/test'
import { accessible, expect, run, signIn, test } from './fixtures.ts'

/** The flows of the workflow, where the page starts. */
const flows = '/workflow'
/** What the workflow is short of, in the administration. */
const setup = '/admin/workflow'
/** The flows there are to read, beside the steps of one of them. */
const rail = (page: Page) => page.getByRole('navigation', { name: 'Flows' })
/** The details of one step, beside the steps it is of. */
const details = (page: Page) => page.getByRole('complementary', { name: 'Details' })
/** Waits for the cards of a drawing to be laid out and still, as a flow is chosen. */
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
 * The page is one board: the flows there are to read, the steps of the one that is open,
 * and the details of a step. There are no tabs to choose between and nothing to search
 * for: what starts by itself is the list, and everything else is reached from it.
 */
test('the page is the flows, their steps, and one button for what may be made', async ({
  page,
}) => {
  await signIn(page, 'admin@example.com', flows)
  await expect(page.getByRole('tab')).toHaveCount(0)
  // A trigger is a flow, said as the sentence it starts with.
  const place = rail(page).getByRole('button', { name: /before insert on audience_tags/ })
  await expect(place).toContainText('place')
  // Two triggers of one name, on two tables, are each a flow of their own table.
  await expect(rail(page).getByRole('button', { name: /keeps_a_tenant/ })).toHaveCount(2)
  await expect(rail(page).getByRole('button', { name: /after insert on contracts/ })).toBeVisible()
  await expect(
    rail(page).getByRole('button', { name: /after delete or update on contract_tenants/ })
  ).toBeVisible()
  // A routine nothing is known to start is listed as one, and nothing is said of what it is
  // short of: that list is the administration's.
  const unstarted = rail(page).getByRole('region', { name: 'Nothing starts these' })
  await expect(unstarted.getByRole('button', { name: /boundary_of/ })).toBeVisible()
  await expect(unstarted).not.toContainText('to set up')
  await accessible(page)
  // One button offers everything that may be made, and says what may not.
  await page.getByRole('button', { name: 'New', exact: true }).click()
  const sheet = page.getByRole('dialog', { name: 'Add to the workflow' })
  await expect(sheet.getByRole('button', { name: /^Trigger/ })).toBeVisible()
  await expect(sheet.getByRole('button', { name: /^Manual link/ })).toBeVisible()
  // The example runs PostgreSQL in the page, which schedules nothing: no job is offered.
  await expect(sheet.getByRole('button', { name: /^Scheduled job/ })).toHaveCount(0)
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
  // A definition is long, and is shown when it is asked for.
  await expect(details(page).getByLabel('Definition')).toHaveCount(0)
  await details(page).getByRole('button', { name: 'Show definition' }).click()
  await expect(details(page).getByLabel('Definition')).toContainText('CREATE TRIGGER')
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
  await expect(sheet.getByRole('button', { name: /^Trigger/ })).toBeVisible()
  await expect(sheet.getByRole('button', { name: /^View/ })).toBeVisible()
  await expect(sheet.getByRole('button', { name: /^Manual link/ })).toHaveCount(0)
  await sheet.getByRole('button', { name: /^Trigger/ }).click()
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
  // What takes a start away says what depends on it, and shows its statement at once.
  await expect(page.getByRole('list', { name: 'What the change does' })).toContainText(
    'nothing is known to start place_tag'
  )
  await expect(page.getByRole('button', { name: 'Show the SQL' })).toHaveCount(0)
  await run(page, /ALTER TABLE "audiences"\."audience_tags" DISABLE TRIGGER "place"/)
  // A start that is not simply working is found at the top of the list, and once.
  const attention = rail(page).getByRole('region', { name: 'Needs attention' })
  await expect(
    attention.getByRole('button', { name: /before insert on audience_tags/ })
  ).toContainText('disabled')
  await expect(
    rail(page).getByRole('button', { name: /before insert on audience_tags/ })
  ).toHaveCount(1)
})

test('the rail lists the flows named so', async ({ page }) => {
  await signIn(page, 'admin@example.com', flows)
  await rail(page).getByLabel('Filter the flows').fill('audience_tags')
  await expect(
    rail(page).getByRole('button', { name: /before insert on audience_tags/ })
  ).toBeVisible()
  await expect(rail(page).getByRole('button', { name: /keeps_a_tenant/ })).toHaveCount(0)
  await rail(page).getByLabel('Filter the flows').fill('no such flow')
  await expect(rail(page).getByText('No flow is named so.')).toBeVisible()
})

test('a routine nothing starts is offered the form that would finish it', async ({ page }) => {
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

test('the administration lists what the workflow is short of', async ({ page }) => {
  await signIn(page, 'admin@example.com', setup)
  const table = page.getByRole('table', { name: 'What the workflow is short of' })
  await expect(table).toBeVisible()
  // A routine nothing is known to touch, and the form that would say what it touches.
  const row = table.getByRole('row', { name: /Link boundary_of to what it uses/ })
  await expect(row).toBeVisible()
  await row.getByRole('button', { name: /^Set up: Link boundary_of/ }).click()
  const sheet = page.getByRole('dialog', { name: 'New manual link' })
  await expect(sheet.getByRole('combobox', { name: 'Function or procedure' })).toHaveValue(
    /^places\.boundary_of\(/
  )
  await page.keyboard.press('Escape')
  await expect(sheet).toHaveCount(0)
  // Each is a way to the step it is short of.
  await row.getByRole('link', { name: /^function places\.boundary_of/ }).click()
  await expect(
    details(page).getByRole('heading', { name: /^function places\.boundary_of/ })
  ).toBeVisible()
  await accessible(page)
})

test('one who may make nothing reads the workflow, and is offered nothing to do', async ({
  page,
}) => {
  await signIn(page, 'alice@example.com', flows)
  await rail(page)
    .getByRole('button', { name: /before insert on audience_tags/ })
    .click()
  await settled(page)
  // Nothing to make, nothing to add after a step, and nothing to do to what starts a flow.
  await expect(page.getByRole('button', { name: 'New', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^Add a step after/ })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Disable', exact: true })).toHaveCount(0)
  // And a step's details say what it is connected to, and nothing of what may be done.
  await page.locator('.workflow-card', { hasText: 'audience_tags' }).first().click()
  await expect(details(page).getByRole('table', { name: 'Used by' })).toBeVisible()
  await expect(details(page).getByRole('button', { name: 'Set up' })).toHaveCount(0)
  // The list of what is short of is the administrator's, and is not offered to her.
  await page.goto(`/#${setup}`)
  await expect(
    page.getByText('You may not make or change anything of this workflow.')
  ).toBeVisible()
  await accessible(page)
})

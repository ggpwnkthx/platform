import type { Page } from '@playwright/test'
import { accessible, expect, run, signIn, test } from './fixtures.ts'

/** The planner of the pipelines, where the page starts. */
const planner = '/workflow'
/** The pipelines and the handlers, beside the plan of one of them. */
const rail = (page: Page) => page.getByRole('navigation', { name: 'Pipelines and handlers' })
/** The details of one step, beside the plan it is of. */
const details = (page: Page) => page.getByRole('complementary', { name: 'Details' })
/** The card of one step of the plan. */
const card = (page: Page, step: string) => page.locator(`.workflow-card[title^="step ${step} "]`)
/** Waits for the cards of a plan to be laid out and still, as a step is added. */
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
 * The page is one board: the pipelines and the handlers on the left, the plan of the one
 * that is open in the middle, and the details of a step on the right. A plan is held while
 * it is made and saved as a statement shown first; a run is started the same way, and what
 * the run says of each step is drawn on the plan.
 */
test('a handler is registered, a pipeline is planned with it, and a run is started', async ({
  page,
}) => {
  await signIn(page, 'admin@example.com', planner)
  await expect(page.getByText('No pipeline has been planned here yet.')).toBeVisible()
  await accessible(page)

  // Two handlers: processes outside PostgreSQL that claim the jobs of the steps that name them.
  for (const name of ['extractor', 'loader']) {
    await rail(page).getByRole('button', { name: 'New handler' }).click()
    const handler = page.getByRole('dialog', { name: 'New handler' })
    await handler.getByLabel('Name').fill(name)
    await handler.getByLabel(/^Runner/).fill('planners')
    await handler.getByRole('button', { name: 'Review SQL' }).click()
    await run(page, /INSERT INTO platform\.handlers/)
    await expect(rail(page).getByRole('button', { name: new RegExp(name) })).toBeVisible()
  }

  // A pipeline being planned for the first time is held until it is saved.
  await rail(page).getByRole('button', { name: 'New pipeline' }).click()
  await expect(rail(page).getByRole('button', { name: /Being planned/ })).toBeVisible()
  await page.getByRole('button', { name: 'Details' }).click()
  const named = page.getByRole('dialog', { name: 'The pipeline' })
  await named.getByLabel('Name').fill('nightly')
  await named.getByLabel('What it is for').fill('What the day sold.')
  await named.getByRole('button', { name: 'Hold it in the plan' }).click()
  await expect(page.getByRole('heading', { name: 'nightly', level: 2 })).toBeVisible()
  await expect(page.getByText('not saved', { exact: true })).toBeVisible()

  // The step that starts the run, and then one that comes after it.
  await page.getByRole('button', { name: 'Add a step' }).click()
  const first = page.getByRole('dialog', { name: 'New step' })
  await first.getByLabel('Name').fill('extract')
  await first.getByRole('button', { name: 'Add the step' }).click()
  await settled(page)
  await page.getByRole('button', { name: 'Add a step after extract' }).click()
  const second = page.getByRole('dialog', { name: 'New step' })
  await second.getByLabel('Name').fill('load')
  await second.getByRole('combobox', { name: 'Handler' }).click()
  await page.getByRole('option', { name: 'loader' }).click()
  await second.getByRole('button', { name: 'Add the step' }).click()
  await settled(page)
  await expect(page.locator('.workflow-card')).toHaveCount(2)
  await expect(card(page, 'extract')).toContainText('Starts the run')
  await expect(card(page, 'load')).toContainText('After extract')

  // Saving the plan is a statement, shown before it runs.
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await run(page, /INSERT INTO platform\.pipelines/)
  await expect(rail(page).getByRole('button', { name: /nightly/ })).toBeVisible()
  await expect(page.getByText('not saved', { exact: true })).toHaveCount(0)

  // A run is started the same way, and its first step waits in the queue: no handler runs
  // in the page.
  await page.getByRole('button', { name: 'Run…' }).click()
  const started = page.getByRole('dialog', { name: 'Start a run of nightly' })
  await started.getByLabel(/^Given to the run/).fill('{"day": "2026-01-01"}')
  await started.getByRole('button', { name: 'Review SQL' }).click()
  await run(page, /platform\.enqueue/)
  await expect(card(page, 'extract')).toContainText('queued')
  // The step after it is not queued until the one before it is done.
  await expect(card(page, 'load')).not.toContainText('queued')

  // What the run says of a step is in its details, beside the plan.
  await card(page, 'extract').click()
  await expect(details(page).getByRole('heading', { name: 'Step extract' })).toBeVisible()
  await expect(details(page).getByLabel('What the step was given')).toContainText('2026-01-01')
  await accessible(page)
})

test('a plan that does not hold together is said so, and is not saved', async ({ page }) => {
  await signIn(page, 'admin@example.com', planner)
  await rail(page).getByRole('button', { name: 'New handler' }).click()
  const handler = page.getByRole('dialog', { name: 'New handler' })
  await handler.getByLabel('Name').fill('extractor')
  await handler.getByLabel(/^Runner/).fill('planners')
  await handler.getByRole('button', { name: 'Review SQL' }).click()
  await run(page, /INSERT INTO platform\.handlers/)
  await rail(page).getByRole('button', { name: 'New pipeline' }).click()
  await page.getByRole('button', { name: 'Details' }).click()
  const named = page.getByRole('dialog', { name: 'The pipeline' })
  await named.getByLabel('Name').fill('Nightly')
  // A name is a lowercase word: the form says so, and holds nothing until it is one.
  await expect(named.getByText('A pipeline is named by a lowercase word.')).toBeVisible()
  await expect(named.getByRole('button', { name: 'Hold it in the plan' })).toBeDisabled()
  await named.getByLabel('Name').fill('nightly')
  await named.getByRole('button', { name: 'Hold it in the plan' }).click()
  // A pipeline is made of steps: with none, the plan is not saved.
  await expect(page.getByRole('status')).toContainText('A pipeline is made of steps')
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled()
  // A step that is not named as a step may be is refused in the form that makes it.
  await page.getByRole('button', { name: 'Add a step' }).click()
  const step = page.getByRole('dialog', { name: 'New step' })
  await step.getByLabel('Name').fill('Extract')
  await expect(step.getByText('A step is named by a lowercase word.')).toBeVisible()
  await expect(step.getByRole('button', { name: 'Add the step' })).toBeDisabled()
})

test('one who has planned nothing is shown nothing to change', async ({ page }) => {
  await signIn(page, 'alice@example.com', planner)
  // Alice has made no pipeline and is shared with none: there is nothing to plan or to save.
  await expect(page.getByText('No pipeline has been planned here yet.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Delete' })).toHaveCount(0)
  await accessible(page)
})

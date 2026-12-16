import type { Page } from '@playwright/test'
import { expect, run, signIn } from '../fixtures.ts'
import { chapter, drawn, review, test } from './shoot.ts'

const shot = chapter('workflows')
/** The pipelines and the handlers, beside the plan of one of them. */
const rail = (page: Page) => page.getByRole('navigation', { name: 'Pipelines and handlers' })
/** The details of one step, beside the plan it is of. */
const details = (page: Page) => page.getByRole('complementary', { name: 'Details' })
/** The card of one step of the plan. */
const card = (page: Page, step: string) => page.locator(`.workflow-card[title^="step ${step} "]`)
/** The run that is shown, whose moment differs from one capture to the next. */
const chosenRun = (page: Page) => page.getByLabel('Which run is shown')

/** Two handlers, registered as the administrator: what a step may name. */
async function handlers(page: Page) {
  for (const name of ['extractor', 'loader']) {
    await rail(page).getByRole('button', { name: 'New handler' }).click()
    const form = page.getByRole('dialog', { name: 'New handler' })
    await form.getByLabel('Name').fill(name)
    await form.getByLabel(/^Runner/).fill('planners')
    if (name === 'extractor') await shot(page, '02-handler', { of: form, height: 640 })
    await form.getByRole('button', { name: 'Review SQL' }).click()
    await run(page, /INSERT INTO platform\.handlers/)
  }
}

test('planning a pipeline, saving it, and starting a run of it', async ({ page }) => {
  await signIn(page, 'admin@example.com', '/workflow')
  await expect(page.getByText('No pipeline has been planned here yet.')).toBeVisible()
  await shot(page, '01-empty')
  await handlers(page)

  // A pipeline is held while it is planned: its name and what it is for first.
  await rail(page).getByRole('button', { name: 'New pipeline' }).click()
  await page.getByRole('button', { name: 'Details' }).click()
  const named = page.getByRole('dialog', { name: 'The pipeline' })
  await named.getByLabel('Name').fill('nightly')
  await named.getByLabel('What it is for').fill('What the day sold, and where it sold.')
  await named.getByRole('button', { name: 'Hold it in the plan' }).click()

  // The step that starts the run, and one that comes after it and is given part of its result.
  await page.getByRole('button', { name: 'Add a step' }).click()
  const first = page.getByRole('dialog', { name: 'New step' })
  await first.getByLabel('Name').fill('extract')
  await first.getByRole('button', { name: 'Add the step' }).click()
  await drawn(page)
  await page.getByRole('button', { name: 'Add a step after extract' }).click()
  const second = page.getByRole('dialog', { name: 'New step' })
  await second.getByLabel('Name').fill('load')
  await second.getByRole('combobox', { name: 'Handler' }).click()
  await page.getByRole('option', { name: 'loader' }).click()
  await second.getByLabel(/^Given \(JSON/).fill('{"rows": {"step": "extract", "path": ["rows"]}}')
  await shot(page, '03-new-step', { of: second, height: 640 })
  await second.getByRole('button', { name: 'Add the step' }).click()
  await drawn(page)
  await shot(page, '04-plan')

  // Saving the plan is a statement, shown before it runs.
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(review(page)).toContainText('INSERT INTO platform.pipelines')
  await shot(page, '05-review-sql', { of: review(page) })
  await run(page, /INSERT INTO platform\.pipelines/)

  // A run is started the same way, and named so that starting it again is the same run.
  await page.getByRole('button', { name: 'Run…' }).click()
  const started = page.getByRole('dialog', { name: 'Start a run of nightly' })
  await started.getByLabel(/^Given to the run/).fill('{"day": "2026-01-01"}')
  await started.getByLabel(/^Started under the name/).fill('nightly-2026-01-01')
  await shot(page, '06-run', { of: started, height: 560 })
  await started.getByRole('button', { name: 'Review SQL' }).click()
  await run(page, /platform\.enqueue/)

  // The step that starts the run waits in the queue: no handler runs in the page. Its details
  // say what it was given; the step after it is not queued until this one is done.
  await expect(card(page, 'extract')).toContainText('queued')
  await expect(card(page, 'load')).not.toContainText('queued')
  await card(page, 'extract').click()
  await expect(details(page).getByRole('heading', { name: 'Step extract' })).toBeVisible()
  await shot(page, '07-run', { mask: [chosenRun(page)] })
})

test('one who has planned nothing', async ({ page }) => {
  await signIn(page, 'alice@example.com', '/workflow')
  await expect(page.getByText('No pipeline has been planned here yet.')).toBeVisible()
  await shot(page, '08-reader')
})

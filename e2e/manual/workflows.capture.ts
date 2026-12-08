import type { Page } from '@playwright/test'
import { expect, run, signIn } from '../fixtures.ts'
import { chapter, drawn, review, test } from './shoot.ts'

const shot = chapter('workflows')
/** The flows there are to read, beside the steps of the one that is open. */
const rail = (page: Page) => page.getByRole('navigation', { name: 'Flows' })
/** The details of one step, beside the steps it is of. */
const details = (page: Page) => page.getByRole('complementary', { name: 'Details' })

test('the flows, and the steps of one', async ({ page }) => {
  await signIn(page, 'admin@example.com', '/workflow')
  await expect(page.getByRole('tab', { name: 'Flows' })).toHaveAttribute('aria-selected', 'true')
  await drawn(page)
  await shot(page, '01-flows')

  // A flow is read as its steps: what starts it, what that calls, and what that touches.
  await rail(page)
    .getByRole('button', { name: /before insert on audience_tags/ })
    .click()
  await drawn(page)
  await expect(page.locator('.workflow-card')).toHaveCount(3)
  await expect(page.getByText('Starts before insert on audience_tags · 2 steps')).toBeVisible()
  await page.locator('.workflow-card', { hasText: 'audience_tags' }).first().click()
  await drawn(page)
  await expect(
    details(page).getByRole('heading', { name: 'table audiences.audience_tags' })
  ).toBeVisible()
  await shot(page, '02-flow-steps')

  // The routines nothing is known to start, each with what it is short of.
  const unstarted = rail(page).getByRole('region', { name: 'Nothing starts these' })
  await unstarted.scrollIntoViewIfNeeded()
  await expect(unstarted.getByRole('button', { name: /boundary_of/ })).toBeVisible()
  await shot(page, '03-nothing-starts-these', { of: rail(page) })

  // One of them: its details say what it is short of, and offer the form that would make it.
  await unstarted.getByRole('button', { name: /boundary_of/ }).click()
  await drawn(page)
  await expect(
    details(page).getByRole('heading', { name: /^function places\.boundary_of/ })
  ).toBeVisible()
  await shot(page, '04-suggestions')
})

test('the map, and what narrows it', async ({ page }) => {
  await signIn(page, 'admin@example.com', '/workflow?tab=map')
  await drawn(page)
  await expect(page.getByText(/^\d+ of \d+ shown$/)).toBeVisible()
  await shot(page, '05-map')

  // A name draws what is named so, and what each of those touches.
  await page.getByLabel('Find on the map').fill('audience_tags')
  await drawn(page)
  await expect(page.locator('.workflow-card')).toHaveCount(4)
  await shot(page, '06-map-narrowed')

  // A card's details say what it touches in words, and each is a way to that card.
  await page.locator('.workflow-card', { hasText: 'audience_labels' }).first().click()
  await drawn(page)
  await expect(
    details(page).getByRole('heading', { name: 'view audiences.audience_labels' })
  ).toBeVisible()
  await shot(page, '07-map-details')
})

test('the functions and the run history', async ({ page }) => {
  await signIn(page, 'admin@example.com', '/workflow?tab=functions')
  await expect(page.getByRole('table', { name: 'Functions and procedures' })).toBeVisible()
  await shot(page, '08-functions')

  await page.getByRole('tab', { name: 'Run history' }).click()
  // The example runs PostgreSQL in the page, which schedules nothing.
  await expect(
    page.getByText('Scheduling is not set up on this server, so there are no runs to show.')
  ).toBeVisible()
  await shot(page, '09-run-history')
})

test('adding to the workflow', async ({ page }) => {
  await signIn(page, 'admin@example.com', '/workflow')
  await drawn(page)

  // One button offers everything that may be made, and says what may not.
  await page.getByRole('button', { name: 'New', exact: true }).click()
  const sheet = page.getByRole('dialog', { name: 'Add to the workflow' })
  await expect(sheet.getByRole('button', { name: 'Trigger', exact: true })).toBeVisible()
  await expect(sheet.getByText('Not available to you here: scheduled job.')).toBeVisible()
  await shot(page, '10-new', { of: sheet, height: 600 })
  await page.keyboard.press('Escape')
  await expect(sheet).toHaveCount(0)

  // The + under a step offers only what may follow that step, and fills the form from it.
  await rail(page)
    .getByRole('button', { name: /before insert on audience_tags/ })
    .click()
  await drawn(page)
  await page.getByRole('button', { name: 'Add a step after audience_tags' }).click()
  const after = page.getByRole('dialog', { name: 'Add after audience_tags' })
  await expect(after.getByRole('button', { name: 'Trigger', exact: true })).toBeVisible()
  await expect(after.getByRole('button', { name: 'Manual link', exact: true })).toHaveCount(0)
  await shot(page, '11-add-after', { of: after, height: 560 })
  await after.getByRole('button', { name: 'Trigger', exact: true }).click()

  const form = page.getByRole('dialog', { name: 'New trigger' })
  await expect(form.getByRole('combobox', { name: 'Table' })).toHaveValue('audiences.audience_tags')
  await form.getByLabel('Name').fill('stamped')
  await form.getByRole('combobox', { name: 'Function' }).click()
  await page.getByRole('option', { name: 'audiences.place_tag()' }).click()
  await shot(page, '12-new-trigger', { of: form, height: 700 })

  // Nothing runs until its SQL has been seen, as everywhere else.
  await form.getByRole('button', { name: 'Review SQL' }).click()
  await expect(review(page)).toContainText(
    'CREATE TRIGGER "stamped" BEFORE INSERT ON "audiences"."audience_tags"'
  )
  await shot(page, '13-review-sql', { of: review(page) })
  await run(page, /CREATE TRIGGER "stamped" BEFORE INSERT ON "audiences"\."audience_tags"/)

  // What was made starts a flow of its own, and is in the list of them.
  const made = rail(page).getByRole('button', { name: /stamped/ })
  await expect(made).toBeVisible()
  await made.scrollIntoViewIfNeeded()
  await made.click()
  await drawn(page)
  await expect(page.getByRole('heading', { name: 'stamped', level: 2, exact: true })).toBeVisible()
  await shot(page, '14-made')
})

test('what a planner may add', async ({ page }) => {
  await signIn(page, 'alice@example.com', '/workflow')
  await drawn(page)
  await page.getByRole('button', { name: 'New', exact: true }).click()
  const sheet = page.getByRole('dialog', { name: 'Add to the workflow' })
  await expect(sheet.getByRole('button', { name: 'Manual link', exact: true })).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Trigger', exact: true })).toHaveCount(0)
  await shot(page, '15-new-planner', { of: sheet, height: 300 })
})

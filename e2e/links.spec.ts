/** The links of a row: what it is linked to is read, and a link is a difference that is shown. */
import type { Page } from '@playwright/test'
import { expect, go, rows, signInAs, statement, test, values } from './support.ts'

/** The statements the page shows, one after another. */
const said = async (app: Page) =>
  (await app.locator('[data-statement] pre').allTextContents()).join('\n')

test.describe.configure({ mode: 'serial' })

test('a row shows what it is linked to', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await rows(app).first().getByRole('button', { name: 'Open the row' }).click()
  // The articles are linked to their tags: the field is in the row's form.
  await expect(app.locator('.kit-field__label', { hasText: /tag/i }).first()).toBeVisible({
    timeout: 30_000,
  })
})

test('a link is chosen, and the statement says what PostgreSQL is told', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await rows(app).first().getByRole('button', { name: 'Open the row' }).click()
  const field = app
    .locator('.kit-field')
    .filter({ has: app.locator('.kit-field__label', { hasText: /tag/i }) })
  const chooser = field.locator('button.kit-chooser')
  await expect(chooser).toBeVisible({ timeout: 30_000 })
  await chooser.click()
  const option = app.getByRole('listbox').getByRole('option').first()
  await expect(option).toBeVisible({ timeout: 10_000 })
  await option.click()
  // The link is a row of the join table: the statement says which.
  await expect
    .poll(async () => (await app.locator('[data-statement] pre').allTextContents()).join('\n'))
    .toContain('article_tags')
  await expect.poll(() => values(app)).not.toBe('')
})

test('a row is made in place, and linked to in one statement', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await rows(app).first().getByRole('button', { name: 'Open the row' }).click()
  await expect(app.getByLabel('Headline')).toBeVisible({ timeout: 20_000 })
  await app.getByRole('button', { name: 'A new Tags' }).click()
  await app.getByLabel('name').fill('Made in place')
  // The new row's id never leaves the statement, and the link is written in the same breath.
  await expect.poll(() => statement(app)).toContain('WITH made AS (INSERT INTO "newsroom"."tags"')
  await expect.poll(async () => await said(app)).toContain('INSERT INTO "newsroom"."article_tags"')
  await app.getByRole('button', { name: 'Make it' }).click()
  await expect(app.locator('[data-standing="ran"]')).toBeVisible({ timeout: 20_000 })
  await app.getByRole('button', { name: 'Close' }).click()
})

test('a link is taken away, and the statement says what PostgreSQL is told', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await rows(app).first().getByRole('button', { name: 'Open the row' }).click()
  const field = app
    .locator('.kit-field')
    .filter({ has: app.locator('.kit-field__label', { hasText: /tag/i }) })
  const chooser = field.locator('button.kit-chooser')
  await expect(chooser).toBeVisible({ timeout: 30_000 })
  // A tag is chosen first, and the link is written.
  await chooser.click()
  const chosen = app.getByRole('listbox').getByRole('option').first()
  await expect(chosen).toBeVisible({ timeout: 10_000 })
  await chosen.click()
  await expect.poll(async () => await said(app)).toContain('INSERT INTO')
  await app.getByRole('button', { name: 'Update' }).click()
  await expect(app.locator('[data-standing="ran"]')).toBeVisible({ timeout: 20_000 })
  // The link is taken away: the same choice again, and the statement says the DELETE.
  await chooser.click()
  await chosen.click()
  await expect.poll(async () => await said(app)).toContain('DELETE FROM')
  await expect.poll(async () => await said(app)).toContain('article_tags')
})

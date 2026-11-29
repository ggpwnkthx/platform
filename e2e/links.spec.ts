/** The links of a row: what it is linked to is read, and a link is a difference that is shown. */
import { expect, go, rows, signInAs, statement, test, values } from './support.ts'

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
  await expect.poll(() => statement(app)).toContain('article_tags')
  await expect.poll(() => values(app)).not.toBe('')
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
  await expect.poll(() => statement(app)).toContain('INSERT INTO')
  await app.getByRole('button', { name: 'Update' }).click()
  await expect(app.locator('[data-standing="ran"]')).toBeVisible({ timeout: 20_000 })
  // The link is taken away: the same choice again, and the statement says the DELETE.
  await chooser.click()
  await chosen.click()
  await expect.poll(() => statement(app)).toContain('DELETE FROM')
  await expect.poll(() => statement(app)).toContain('article_tags')
})

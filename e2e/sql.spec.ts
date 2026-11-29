/** The SQL page: the reader's own statement, run as the reader, and what PostgreSQL says. */
import { expect, go, signInAs, test } from './support.ts'

test('a statement is run, as the reader', async ({ app }) => {
  await go(app, '/sql')
  await signInAs(app, 'admin@example.com')
  // The statement is the reader's own, and is shown before it runs.
  const statement = app.getByLabel('Statement')
  await expect(statement).toBeVisible({ timeout: 30_000 })
  await statement.fill('SELECT count(*)::int AS articles FROM newsroom.articles')
  await app.getByRole('button', { name: 'Run' }).click()
  await expect(app.getByRole('columnheader', { name: 'articles' })).toBeVisible({ timeout: 20_000 })
  await expect(app.locator('.rdg-row').first()).toContainText('60')
})

test('a refusal is said in PostgreSQL own words', async ({ app }) => {
  await go(app, '/sql')
  await signInAs(app, 'admin@example.com')
  const statement = app.getByLabel('Statement')
  await expect(statement).toBeVisible({ timeout: 30_000 })
  await statement.fill('SELECT * FROM newsroom.nothing')
  await app.getByRole('button', { name: 'Run' }).click()
  const refusal = app.locator('[data-refusal]')
  await expect(refusal).toBeVisible({ timeout: 20_000 })
  await expect(refusal).toContainText('42P01')
})

test('the plan of a statement is shown, and the statement is not run', async ({ app }) => {
  await go(app, '/sql')
  await signInAs(app, 'admin@example.com')
  const statement = app.getByLabel('Statement')
  await expect(statement).toBeVisible({ timeout: 30_000 })
  await statement.fill("SELECT * FROM newsroom.articles WHERE status = 'published'")
  await app.getByRole('button', { name: 'Explain' }).click()
  await expect(app.locator('.kit-document')).toContainText('Scan', { timeout: 20_000 })
})

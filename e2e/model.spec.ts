/** The model, as the administrator: the columns of a table, and a change shown before it runs. */
import { expect, go, rows, signInAs, statement, test } from './support.ts'

test.describe.configure({ mode: 'serial' })

test('the columns of a table are listed, as PostgreSQL holds them', async ({ app }) => {
  await go(app, '/schemas/newsroom/articles')
  await signInAs(app, 'admin@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  await expect(app.getByRole('gridcell', { name: 'title', exact: true }).first()).toBeVisible()
  await expect(app.getByRole('gridcell', { name: 'word_count', exact: true }).first()).toBeVisible()
})

test('a column is added, and the statement is shown before it runs', async ({ app }) => {
  await go(app, '/schemas/newsroom/articles')
  await signInAs(app, 'admin@example.com')
  await app.getByRole('button', { name: 'Add a column' }).click()
  await app.getByLabel('Name').fill('reading_time')
  await app.getByLabel('Type').fill('integer')
  // The statement says what PostgreSQL is told, and nothing has run yet.
  await expect.poll(() => statement(app)).toContain('ADD COLUMN "reading_time" integer')
  await expect(rows(app).getByRole('gridcell', { name: 'reading_time' })).toHaveCount(0)
  await app.getByRole('button', { name: 'Run' }).click()
  await expect(app.locator('[data-standing="ran"]')).toBeVisible({ timeout: 20_000 })
  await go(app, '/schemas/newsroom/articles')
  await expect(rows(app).getByRole('gridcell', { name: 'reading_time' })).toHaveCount(1)
})

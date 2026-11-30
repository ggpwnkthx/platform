/** The rows that point at a row: a section says which articles are filed under it. */
import { expect, go, rows, signInAs, test } from './support.ts'

test.describe.configure({ mode: 'serial' })

test('a row says what points at it', async ({ app }) => {
  await go(app, '/newsroom.sections')
  await signInAs(app, 'admin@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  await rows(app).first().getByRole('button', { name: 'Open the row' }).click()
  // The aside of the row says what stands on it.
  const aside = app.getByRole('complementary', { name: 'The row' })
  await expect(aside).toBeVisible({ timeout: 20_000 })
  await expect(aside).toContainText('Rows that point here')
  await expect(aside).toContainText('articles')
})

test('the row that points at it opens', async ({ app }) => {
  await go(app, '/newsroom.sections')
  await signInAs(app, 'admin@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  await rows(app).first().getByRole('button', { name: 'Open the row' }).click()
  const aside = app.getByRole('complementary', { name: 'The row' })
  await expect(aside).toBeVisible({ timeout: 20_000 })
  const article = aside.getByRole('button', { name: /.+/, exact: false }).first()
  await expect(article).toBeVisible({ timeout: 20_000 })
  await article.click()
  // The row that pointed at it is now the page.
  await expect(app.getByLabel('Headline')).toBeVisible({ timeout: 20_000 })
})

/** CSV in and out: the rows as a file, and the rows of a file. */
import { expect, go, rows, signInAs, test } from './support.ts'

test('the rows are saved as a CSV file, as the reader may read them', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  await app.getByRole('button', { name: 'Save as CSV' }).click()
  // The file holds the columns of the view, and the rows of the page.
  await expect(app.locator('.kit-document')).toContainText('title', { timeout: 20_000 })
  await expect(app.getByRole('link', { name: 'Download' })).toBeVisible()
  await app.getByRole('button', { name: 'Close' }).click()
})

test('rows are added from a CSV file, and the statement is shown before it runs', async ({
  app,
}) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  await app.getByRole('button', { name: 'Rows from a CSV file' }).click()
  await app.locator('input[type=file]').setInputFiles({
    name: 'rows.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('title,status\nA story from a file,draft\n'),
  })
  // The statement is shown, with the values it holds, before it runs.
  await expect
    .poll(async () => app.locator('[data-statement] pre').textContent())
    .toContain('INSERT INTO "newsroom"."articles"')
  await expect(app.locator('.kit-statement__values').first()).toContainText('A story from a file')
})

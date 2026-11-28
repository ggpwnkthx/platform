/** Rows, as the administrator: read in pages, and written under their version. */
import { cell, expect, go, rows, signInAs, statement, test, values } from './support.ts'

test.describe.configure({ mode: 'serial' })

test('the rows of a table are read, in pages', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  await expect(app.getByText(/rows · page 1/)).toBeVisible()
  await expect(await cell(app, 0, 'Headline')).not.toBeEmpty()
})

test("a row is opened, and its fields are the table's own", async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await rows(app).first().getByRole('button', { name: 'Open the row' }).click()
  await expect(app.getByLabel('Headline')).toBeVisible({ timeout: 30_000 })
  await expect(app.getByLabel('status')).toBeVisible()
  // The row says of itself: its key, its version, and who made it.
  await expect(app.getByLabel('The row')).toContainText('version')
})

test('a change is shown before it runs, with the values it holds', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await rows(app).first().getByRole('button', { name: 'Open the row' }).click()
  const headline = app.getByLabel('Headline')
  await expect(headline).toBeVisible({ timeout: 30_000 })
  const said = await headline.inputValue()
  await headline.fill(`${said}, at last`)
  // The statement is what runs: it holds the value, and says where it goes.
  await expect.poll(() => statement(app)).toContain('UPDATE')
  await expect.poll(() => statement(app)).toContain('$1')
  await expect.poll(() => values(app)).toContain('at last')
  // Nothing is written until the statement is run.
  await expect(app.getByRole('button', { name: 'Update' })).toBeEnabled()
})

test('the row is written when the statement is run', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await rows(app).first().getByRole('button', { name: 'Open the row' }).click()
  const headline = app.getByLabel('Headline')
  await expect(headline).toBeVisible({ timeout: 30_000 })
  const said = await headline.inputValue()
  await headline.fill(`${said}, written`)
  await app.getByRole('button', { name: 'Update' }).click()
  // The statement says where it stands: it ran as the reader.
  await expect(app.locator('[data-standing="ran"]')).toBeVisible({ timeout: 20_000 })
  // The row holds what was written: it is read again by its own key.
  const id = app.url().split('/').pop()
  await go(app, `/newsroom.articles/${id}`)
  await expect(app.getByLabel('Headline')).toHaveValue(/written/, { timeout: 20_000 })
})

/** The column's own menu: what may be done to it, where the reader looks for it. */
import { expect, go, rows, signInAs, statement, test } from './support.ts'

test.describe.configure({ mode: 'serial' })

/** The menu of a column, in the head of the grid. */
const menu = async (app: import('@playwright/test').Page, name: string) => {
  await app
    .getByRole('columnheader', { name: new RegExp(`^${name}`) })
    .getByRole('button')
    .click()
}

test('a column is filtered by, from its own menu', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  await menu(app, 'status')
  await app.getByRole('menuitem', { name: 'Filter by this column' }).click()
  // The filter opens on the column that was named.
  const column = app.getByLabel('Column', { exact: true })
  await expect(column).toBeVisible({ timeout: 10_000 })
  await expect(column).toHaveValue('status')
  await app.getByLabel('Value').fill('review')
  await app.getByRole('button', { name: 'Add the condition' }).click()
  // The condition is said in the address, and the rows are read again.
  await expect.poll(() => decodeURIComponent(app.url())).toContain('status')
  await expect(app.locator('.kit-note').first()).toContainText('rows')
})

test('a column is altered, from its own menu', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  await menu(app, 'status')
  await app.getByRole('menuitem', { name: 'Alter this column' }).click()
  // The model opens on the column that was named, with its own change.
  await expect(app.getByRole('heading', { name: 'articles' })).toBeVisible({ timeout: 20_000 })
  await expect(app.getByRole('tab', { name: 'Columns' })).toBeVisible()
  await expect(app.getByRole('dialog', { name: 'The column' })).toBeVisible({ timeout: 20_000 })
  await expect(app.getByRole('dialog', { name: 'The column' })).toContainText('Type')
})

test('a column is dropped, and the statement is shown before it runs', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  await menu(app, 'word_count')
  await app.getByRole('menuitem', { name: 'Drop this column' }).click()
  // The statement is shown, and nothing is written.
  const dialog = app.getByRole('dialog', { name: /The column word_count is taken away/ })
  await expect(dialog).toBeVisible({ timeout: 10_000 })
  await expect.poll(() => statement(app)).toContain('DROP COLUMN')
  await dialog.getByRole('button', { name: 'Drop the column' }).click()
  // The column is gone: the model does not hold it any more.
  await expect(app.getByRole('columnheader', { name: /^word_count/ })).toHaveCount(0, {
    timeout: 20_000,
  })
})

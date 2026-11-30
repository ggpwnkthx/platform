/** The revisions of a row: what was done to it, and what each change changed. */
import type { Page } from '@playwright/test'
import { expect, go, rows, signInAs, test } from './support.ts'

/** A cell of the first row of the table, by its column's name. */
const cellOf = async (page: Page, name: string) => {
  const names = await page.getByRole('columnheader').allTextContents()
  const at = names.findIndex((said) => said.startsWith(name))
  return page.locator('.rdg-row').first().getByRole('gridcell').nth(at)
}

test.describe.configure({ mode: 'serial' })

test('the row says what was done to it, and what it changed', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  // A cell is edited and the change is run: the row's history holds it.
  const cell = await cellOf(app, 'Headline')
  await cell.dblclick()
  const editor = app.locator('.kit-cell-editor')
  await expect(editor).toBeVisible({ timeout: 10_000 })
  await editor.fill('A headline the desk changed')
  await editor.press('Enter')
  await app.getByRole('button', { name: 'Run' }).click()
  // The write is done when the statement bar is empty: nothing is staged any more.
  await expect(app.getByRole('button', { name: 'Run' })).toBeHidden({ timeout: 20_000 })
  // The row is found by what it now says.
  await app.getByLabel('Search the rows').fill('A headline the desk changed')
  await expect(rows(app).first()).toContainText('A headline the desk changed', { timeout: 20_000 })
  await rows(app).first().getByRole('button', { name: 'Open the row' }).click()
  // The row opens, and its aside says what was done to it.
  const aside = app.getByRole('complementary', { name: 'The row' })
  await expect(aside).toBeVisible({ timeout: 20_000 })
  await expect(aside).toContainText('Revisions')
  await expect(aside).toContainText('A headline the desk changed')
})

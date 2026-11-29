/** The guard: while a change is staged and not written, leaving the page asks first. */
import { cell, expect, go, rows, signInAs, statement, test } from './support.ts'

test.describe.configure({ mode: 'serial' })

/** A cell of the first row of the grid is edited, and the change is staged. */
const stage = async (app: Parameters<typeof go>[0]) => {
  const headline = await cell(app, 0, 'Headline')
  await headline.dblclick()
  const editor = app.locator('.kit-cell-editor')
  await expect(editor).toBeVisible({ timeout: 10_000 })
  await editor.fill('Held, not written')
  await editor.press('Enter')
  await expect.poll(() => statement(app)).toContain('UPDATE')
}

test('a staged change asks before the page is left', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  await stage(app)
  // The reader asks for another page: the page asks first.
  await app.getByRole('link', { name: 'SQL' }).click()
  const dialog = app.getByRole('dialog', { name: 'Changes that are not written' })
  await expect(dialog).toBeVisible({ timeout: 10_000 })
  // Staying keeps the change, and the statement it would run.
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toBeHidden({ timeout: 10_000 })
  await expect.poll(() => statement(app)).toContain('UPDATE')
  expect(app.url()).toContain('/newsroom.articles')
  // Leaving loses it, and the page is left.
  await app.getByRole('link', { name: 'SQL' }).click()
  await expect(dialog).toBeVisible({ timeout: 10_000 })
  await dialog.getByRole('button', { name: 'Leave and lose them' }).click()
  await expect(app.getByRole('heading', { name: 'Ask the database' })).toBeVisible({
    timeout: 20_000,
  })
})

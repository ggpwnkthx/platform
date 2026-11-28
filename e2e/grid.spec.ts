/** The grid: a cell is edited, the change is staged, and the statement is shown before it runs. */
import { cell, expect, go, rows, signInAs, statement, test, values } from './support.ts'

test.describe.configure({ mode: 'serial' })

test('a cell is edited, and the change is staged, not written', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  const cell = rows(app).first().getByRole('gridcell').nth(1)
  await cell.dblclick()
  const editor = app.locator('.kit-cell-editor')
  await expect(editor).toBeVisible({ timeout: 10_000 })
  await editor.fill('Edited in the grid')
  await editor.press('Enter')
  // The statement says what would be written, with its values under it.
  await expect.poll(() => statement(app)).toContain('UPDATE')
  await expect.poll(() => statement(app)).toContain('$1')
  await expect.poll(() => values(app)).toContain('Edited in the grid')
  // Nothing has run: the change is held, and the button that runs it is there.
  await expect(rows(app).first().getByRole('gridcell').nth(1)).toContainText('Edited in the grid')
  await expect(app.getByRole('button', { name: 'Run' })).toBeVisible()
})

test('the staged change is written when it is run', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  const cell = rows(app).first().getByRole('gridcell').nth(1)
  await cell.dblclick()
  const editor = app.locator('.kit-cell-editor')
  await expect(editor).toBeVisible({ timeout: 10_000 })
  await editor.fill('Written by the grid')
  await editor.press('Enter')
  await expect.poll(() => statement(app)).toContain('UPDATE')
  await app.getByRole('button', { name: 'Run' }).click()
  await expect
    .poll(async () => (await rows(app).first().getByRole('gridcell').nth(1).textContent()) ?? '', {
      timeout: 20_000,
    })
    .toContain('Written by the grid')
})

test('the gutter opens the row', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  await rows(app).first().getByRole('button', { name: 'Open the row' }).click()
  await expect(app.getByLabel('Headline')).toBeVisible({ timeout: 10_000 })
})

test('the rows are grouped, and each group says how many it holds', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  await app.getByRole('button', { name: 'Group by' }).click()
  await app.getByRole('menuitem', { name: 'status', exact: true }).click()
  // The group is a group: it says what it is, and how many rows PostgreSQL counted in it.
  await expect(app.locator('.kit-group__count').first()).toBeVisible({ timeout: 20_000 })
  // The arrangement is said in the address, so it is the reader's.
  expect(decodeURIComponent(app.url())).toContain('groupBy')
})

test('a row is opened in place, and the reader steps through the page', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  // A cell that cannot be edited opens the row in place.
  await (await cell(app, 0, 'version')).click()
  await expect(app.locator('.kit-expanded')).toBeVisible({ timeout: 20_000 })
  await expect(app.locator('.kit-expanded')).toContainText('1 of')
  await app.getByRole('button', { name: 'Next' }).click()
  await expect(app.locator('.kit-expanded')).toContainText('2 of')
})

/** The cells of the grid: a range of them, the menu of one, and a new row made in it. */
import { expect, go, rows, signInAs, statement, test, values, cell } from './support.ts'

test.describe.configure({ mode: 'serial' })

test('a range of cells is chosen, copied, and pasted as a change that is staged', async ({
  app,
}) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  // The cell that is active is the anchor; the shift key extends the range to another.
  await (await cell(app, 0, 'Headline')).click()
  await (await cell(app, 1, 'Headline')).click({ modifiers: ['Shift'] })
  // The range is drawn: the cells it covers are marked.
  await expect(app.locator('.kit-cell--range')).toHaveCount(2)
  // The shift key and the arrows extend it over another column.
  await app.keyboard.press('Shift+ArrowRight')
  await expect(app.locator('.kit-cell--range')).toHaveCount(4)
  // The range is copied as TSV: one line for each row of it.
  await app.keyboard.press('Control+C')
  const copied = await app.evaluate(() => navigator.clipboard.readText())
  expect(copied.split('\n')).toHaveLength(2)
  expect(copied).toContain('\t')
  // The paste is a change to each cell of the range, staged and not written.
  await (await cell(app, 3, 'Headline')).click()
  await app.keyboard.press('Control+V')
  await expect.poll(() => statement(app)).toContain('UPDATE')
  await expect.poll(() => values(app)).toContain(copied.split('\n')[0]!.split('\t')[0]!)
})

test('a cell has a menu of its own, and what it does is staged', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  const first = await cell(app, 0, 'Headline')
  // Any change staged before this one is forgotten: this is about this cell.
  const discard = app.getByRole('button', { name: 'Discard' })
  if (await discard.count()) await discard.click()
  // The menu of a cell: the browser's own context menu, or the key that opens a menu
  // everywhere else.
  await first.click({ button: 'right' })
  const menu = app.getByRole('menu')
  await expect(menu).toBeVisible({ timeout: 10_000 })
  // It says the value the cell holds, in PostgreSQL's own words.
  await expect(menu).toContainText('The raw value:')
  // The value is set to nothing, and the change is staged: the statement says so.
  await menu.getByRole('menuitem', { name: 'Set to null' }).click()
  await expect.poll(() => statement(app)).toContain('UPDATE')
  await expect.poll(() => values(app)).toContain('null')
  // And the change is forgotten: the cell is as it was read.
  await first.click({ button: 'right' })
  await menu.getByRole('menuitem', { name: 'Undo the change' }).click()
  await expect.poll(() => statement(app)).not.toContain('UPDATE')
})

test('a new row is made in the grid, and its INSERT is shown before it runs', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  // The line of a new row is at the end of the grid.
  const line = app.getByRole('button', { name: 'New row' })
  await expect(line).toBeVisible({ timeout: 10_000 })
  await line.click()
  // The row is written in the grid, and what it holds is staged: the INSERT is shown.
  const cell = app.locator('.rdg-row').first().getByRole('gridcell').nth(2)
  await cell.dblclick()
  const editor = app.locator('.kit-cell-editor')
  await expect(editor).toBeVisible({ timeout: 10_000 })
  await editor.fill('A row made in the grid')
  await editor.press('Enter')
  await expect.poll(() => statement(app)).toContain('INSERT')
  await expect.poll(() => values(app)).toContain('A row made in the grid')
})

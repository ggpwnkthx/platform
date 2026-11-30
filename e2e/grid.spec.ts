/** The grid: a cell is edited, the change is staged, and the statement is shown before it runs. */
import type { Page } from '@playwright/test'
import { expect, go, rows, signInAs, statement, test, values, cell } from './support.ts'

/** The rows of the grid that are rows of the table, and not the head of a group. */
const data = (page: Page) =>
  page.locator('.rdg-row').filter({ hasNot: page.locator('.kit-grouphead') })

/** A cell of the first row of the table, by its column's name. */
const cellOf = async (page: Page, name: string) => {
  const names = await page.getByRole('columnheader').allTextContents()
  const at = names.findIndex((said) => said.startsWith(name))
  return data(page).first().getByRole('gridcell').nth(at)
}

test.describe.configure({ mode: 'serial' })

test('a cell is edited, and the change is staged, not written', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  const cell = await cellOf(app, 'Headline')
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
  await expect(await cellOf(app, 'Headline')).toContainText('Edited in the grid')
  await expect(app.getByRole('button', { name: 'Run' })).toBeVisible()
})

test('the staged change is written when it is run', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  const cell = await cellOf(app, 'Headline')
  await cell.dblclick()
  const editor = app.locator('.kit-cell-editor')
  await expect(editor).toBeVisible({ timeout: 10_000 })
  await editor.fill('Written by the grid')
  await editor.press('Enter')
  await expect.poll(() => statement(app)).toContain('UPDATE')
  await app.getByRole('button', { name: 'Run' }).click()
  await expect
    .poll(async () => (await cellOf(app, 'Headline')).textContent() ?? '', {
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

test('a column is pinned, and it stays at the left', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  await app.getByRole('button', { name: /^Columns \d+\/\d+$/ }).click()
  await app.getByRole('menuitem', { name: 'Pin status' }).click()
  // The pinned column is the first of them, and the arrangement is said in the address.
  const names = await app.getByRole('columnheader').allTextContents()
  const at = (name: string) => names.findIndex((said) => said.startsWith(name))
  expect(at('status')).toBeLessThan(at('Headline'))
  expect(decodeURIComponent(app.url())).toContain('pinned')
})

test('a group is opened, and it reads its own pages', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  await app.getByRole('button', { name: 'Group by' }).click()
  await app.getByRole('menuitem', { name: 'status', exact: true }).click()
  // The groups are PostgreSQL's own: each says what it is, and how many rows it holds.
  const heads = app.locator('.kit-grouphead')
  await expect(heads).toHaveCount(3, { timeout: 20_000 })
  const published = heads.filter({ hasText: 'published' })
  await expect(published).toContainText('36')
  // No group is open: the grid holds the heads of the groups, and no rows.
  await expect(data(app)).toHaveCount(0)
  // The group is opened: it reads its own rows, from PostgreSQL, and its own page.
  await published.click()
  await expect(data(app).first()).toBeVisible({ timeout: 20_000 })
  // The count is of the whole group, as PostgreSQL counted it, and not of a page of it.
  await expect(app.locator('.kit-note').first()).toContainText('published: 36 rows')
  // The rows are the group's own: every one of them is published.
  await expect(await cellOf(app, 'status')).toContainText('published')
  // The group is in the address, with the page of it that is shown.
  expect(decodeURIComponent(app.url())).toContain('"key":"published"')
  // The group has pages of its own: the table's page is not the group's.
  const first = await (await cellOf(app, 'Headline')).textContent()
  await app.getByRole('button', { name: 'Next page' }).click()
  await expect(app.locator('.kit-note').first()).toContainText('page 2')
  await expect.poll(async () => await (await cellOf(app, 'Headline')).textContent()).not.toBe(first)
})

test('a row is opened in place, and the reader steps through the page', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  // The columns of the row itself are at the right of the grid, and one of them cannot be
  // edited: a cell that cannot be edited opens the row in place.
  await app
    .locator('.rdg')
    .first()
    .evaluate((el) => el.scrollTo({ left: el.scrollWidth }))
  await expect(app.getByRole('columnheader', { name: 'version' })).toBeVisible()
  await expect(async () => {
    await rows(app).first().getByRole('gridcell').last().click()
    await expect(app.locator('.kit-expanded')).toBeVisible({ timeout: 3000 })
  }).toPass({ timeout: 30_000 })
  await expect(app.locator('.kit-expanded')).toContainText('1 of')
  await app.getByRole('button', { name: 'Next' }).click()
  await expect(app.locator('.kit-expanded')).toContainText('2 of')
})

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

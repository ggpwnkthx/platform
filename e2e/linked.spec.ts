/** The links of a row, chosen in the grid: the statement is shown before it runs. */
import { expect, go, rows, signInAs, statement, test } from './support.ts'

test.describe.configure({ mode: 'serial' })

/**
 * The cell of the first row, by its column's name. The grid is scrolled to the column
 * first: the columns of a table are wider than the page.
 */
const cellOf = async (app: import('@playwright/test').Page, name: string) => {
  const names = await app.getByRole('columnheader').allTextContents()
  if (!names.some((said) => said.startsWith(name)))
    await app
      .locator('.rdg')
      .first()
      .evaluate((el) => el.scrollTo({ left: el.scrollWidth }))
  const at = (await app.getByRole('columnheader').allTextContents()).findIndex((said) =>
    said.startsWith(name)
  )
  return rows(app).first().getByRole('gridcell').nth(at)
}

test('a row is linked from the grid, and the statement is shown before it runs', async ({
  app,
}) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  // The column of the links is in the grid, and it says what the row is linked to.
  const cell = await cellOf(app, 'Tags')
  await expect(cell).toBeVisible({ timeout: 20_000 })
  const before = (await cell.textContent()) ?? ''
  // The cell is edited: the rows it may be linked to are offered. The grid is read again
  // as the page is asked, and a cell that is read again between the two clicks of a double
  // click is not edited: the double click is made again.
  const chooser = app.getByRole('button', { name: /The rows it is linked to/ })
  for (let at = 0; at < 3; at += 1) {
    await cell.dblclick()
    if (await chooser.isVisible().catch(() => false)) break
    await app.keyboard.press('Escape')
  }
  await expect(chooser).toBeVisible({ timeout: 20_000 })
  await chooser.click()
  await app.getByRole('option').first().click()
  // The link is staged: the statement says what would be written, and the cell is marked.
  await expect.poll(() => statement(app)).toContain('INSERT INTO "newsroom"."article_tags"')
  await expect(await cellOf(app, 'Tags')).toHaveClass(/kit-cell--staged/)
  // Nothing is written until the statement is run.
  await app.getByRole('button', { name: 'Run' }).click()
  await expect
    .poll(async () => (await (await cellOf(app, 'Tags')).textContent()) ?? '', { timeout: 20_000 })
    .not.toBe(before)
})

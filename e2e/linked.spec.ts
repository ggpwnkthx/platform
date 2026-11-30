/** The links of a row, chosen in the grid: the statement is shown before it runs. */
import { cell, expect, go, rows, signInAs, statement, test } from './support.ts'

test.describe.configure({ mode: 'serial' })

test('a row is linked from the grid, and the statement is shown before it runs', async ({
  app,
}) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  // The column of the links is in the grid, and it says what the row is linked to.
  const link = await cell(app, 0, 'Tags')
  await expect(link).toBeVisible({ timeout: 20_000 })
  const before = (await link.textContent()) ?? ''
  // The cell is edited: the rows it may be linked to are offered. The grid is read again
  // as the page is asked, and a cell that is read again between the two clicks of a double
  // click is not edited: the double click is made again. The editor is waited for, and not
  // merely looked for: an editor that is opening is not to be closed by the retry.
  const chooser = app.getByRole('button', { name: /The rows it is linked to/ })
  for (let at = 0; at < 3; at += 1) {
    await link.dblclick()
    const opened = await chooser
      .waitFor({ state: 'visible', timeout: 5_000 })
      .then(() => true)
      .catch(() => false)
    if (opened) break
    await app.keyboard.press('Escape')
  }
  await expect(chooser).toBeVisible({ timeout: 20_000 })
  await chooser.click()
  await app.getByRole('option').first().click()
  // The link is staged: the statement says what would be written, and the cell is marked.
  await expect.poll(() => statement(app)).toContain('INSERT INTO "newsroom"."article_tags"')
  await expect(await cell(app, 0, 'Tags')).toHaveClass(/kit-cell--staged/)
  // Nothing is written until the statement is run.
  await app.getByRole('button', { name: 'Run' }).click()
  await expect
    .poll(async () => (await (await cell(app, 0, 'Tags')).textContent()) ?? '', { timeout: 20_000 })
    .not.toBe(before)
})

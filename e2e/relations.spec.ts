/** A relation: the cell says the name of the row it points at, not its key. */
import { expect, go, rows, signInAs, test } from './support.ts'

test.describe.configure({ mode: 'serial' })

test('a relation says the name of the row it points at', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  // The section column points at a row of another table; the cell says its name.
  const cell = rows(app).first().getByRole('gridcell').nth(3)
  await expect(cell).not.toBeEmpty({ timeout: 20_000 })
  await expect(cell).toContainText(/Politics|City|Business|Culture|Sport|Science|Opinion|Weather/)
})

test('the row it points at opens in a drawer over the page', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  // The row is met where the row that points at it is.
  await rows(app)
    .first()
    .getByRole('button', { name: /Politics|City|Business|Culture|Sport|Science|Opinion|Weather/ })
    .click()
  const drawer = app.locator('.kit-drawer')
  await expect(drawer).toBeVisible({ timeout: 20_000 })
  await expect(drawer).toContainText('sections')
  await app.getByRole('button', { name: 'Close' }).click()
})

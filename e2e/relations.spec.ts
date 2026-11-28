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

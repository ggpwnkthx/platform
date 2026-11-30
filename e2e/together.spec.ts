/** The rows chosen in the grid: they are changed together, and the statements are shown. */
import { expect, go, rows, signInAs, statement, test } from './support.ts'

test.describe.configure({ mode: 'serial' })

test('the chosen rows are changed together, and the statement is shown first', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  // Two rows are chosen.
  const choices = app.getByRole('checkbox', { name: /^Choose the row/ })
  await choices.nth(0).check()
  await choices.nth(1).check()
  await expect(app.getByRole('group', { name: 'The chosen rows' })).toContainText('2 chosen')
  // The change is made in one form, for both of them.
  await app.getByRole('button', { name: 'Change them together' }).click()
  const drawer = app.getByRole('dialog')
  await expect(drawer).toBeVisible({ timeout: 10_000 })
  // A value neither of the two rows holds: both are changed.
  await drawer.getByLabel('status').selectOption('published')
  await drawer.getByRole('button', { name: 'Change them' }).click()
  // One statement for each row, shown, and nothing written.
  await expect.poll(() => statement(app)).toContain('UPDATE')
  const said = await statement(app)
  expect(said.match(/UPDATE/g)?.length).toBe(2)
  await expect(app.getByRole('button', { name: 'Run' })).toBeVisible()
})

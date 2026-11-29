/** The rows chosen in the grid: a bar of actions, and the statements that take them away. */
import { cell, expect, go, rows, signInAs, statement, test } from './support.ts'

test.describe.configure({ mode: 'serial' })

test('the rows chosen are taken away, and the statement is shown first', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  // A row is chosen: the bar of what may be done to the chosen rows appears.
  await app
    .getByRole('checkbox', { name: /^Choose the row/ })
    .first()
    .check()
  await expect(app.getByRole('group', { name: 'The chosen rows' })).toBeVisible({ timeout: 10_000 })
  await expect(app.getByRole('group', { name: 'The chosen rows' })).toContainText('1 chosen')
  // The taking away is staged: the statement is shown, and nothing is written.
  await app.getByRole('button', { name: 'Delete the chosen rows' }).click()
  await expect.poll(() => statement(app)).toContain('DELETE')
  await expect(rows(app).first()).toBeVisible()
  // The row is gone when the statement is run.
  const headline = await (await cell(app, 0, 'Headline')).textContent()
  await app.getByRole('button', { name: 'Run' }).click()
  await expect
    .poll(async () => (await (await cell(app, 0, 'Headline')).textContent()) ?? '', {
      timeout: 20_000,
    })
    .not.toBe(headline)
})

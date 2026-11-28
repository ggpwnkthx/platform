/** A reader who owns nothing: alice is held to her grants and to the row policies, by PostgreSQL. */
import { cell, expect, go, rows, signInAs, test } from './support.ts'

test.describe.configure({ mode: 'serial' })

test('alice reads the rows she may, and not the column she may not', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'alice@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  // The hidden column is there, and empty: PostgreSQL did not give it to her.
  await expect(await cell(app, 0, 'internal_notes')).toBeEmpty()
  await expect(await cell(app, 0, 'Headline')).not.toBeEmpty()
})

test('a reader who owns nothing is offered no change to the model', async ({ app }) => {
  await go(app, '/schemas/newsroom/articles')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  await expect(app.getByRole('button', { name: 'Add a column' })).toHaveCount(0)
})

test('the pane holds the tables of the schema in view', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'alice@example.com')
  const pane = app.getByRole('navigation', { name: 'Schema' })
  await expect(pane.getByText('Articles')).toBeVisible({ timeout: 30_000 })
  await expect(pane.getByText('Sections')).toBeVisible()
})

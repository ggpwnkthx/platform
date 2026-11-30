/** A reader who owns nothing: alice is held to her grants and to the row policies, by PostgreSQL. */
import { cell, expect, go, rows, signInAs, test } from './support.ts'

test.describe.configure({ mode: 'serial' })

test('alice reads the rows she may, and not the column she may not', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'alice@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  // The hidden column is there, and empty: PostgreSQL did not give it to her. She does
  // not learn its display name either: the column is called by its own name.
  await expect(await cell(app, 0, 'internal_notes')).toBeEmpty()
  await expect(app.getByRole('columnheader', { name: /Legal flags/ })).toHaveCount(0)
  await expect(await cell(app, 0, 'Headline')).not.toBeEmpty()
})

test('a reader who owns nothing is offered no change to the model', async ({ app }) => {
  await go(app, '/schemas/newsroom/articles')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  await expect(app.getByRole('button', { name: 'Add a column' })).toHaveCount(0)
  // Nor a constraint, a policy, a privilege, a link or a saying: PostgreSQL says who may
  // change each of them, and she may not.
  await app.getByRole('tab', { name: 'Constraints and indexes' }).click()
  await expect(app.getByRole('button', { name: 'Add a constraint' })).toHaveCount(0)
  await app.getByRole('tab', { name: 'Policies' }).click()
  await expect(app.getByRole('button', { name: 'Add a policy' })).toHaveCount(0)
  await app.getByRole('tab', { name: 'Privileges' }).click()
  await expect(app.getByRole('button', { name: 'Add a privilege' })).toHaveCount(0)
  await app.getByRole('tab', { name: 'Links' }).click()
  await expect(app.getByRole('button', { name: 'Add a join table' })).toHaveCount(0)
  await app.getByRole('tab', { name: 'Metadata' }).click()
  await expect(app.getByRole('button', { name: 'Add a saying' })).toHaveCount(0)
})

test('a column the reader may read and not write carries a lock', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'alice@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  // The columns of the row itself are PostgreSQL's own: they are read, and not written.
  await expect(app.locator('.kit-locked').first()).toBeVisible()
})

test('a column the reader may write and not read takes a value', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'alice@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  // The embargo note is alice's to write, and not hers to read: the cell is empty, and the
  // column is an input in the row's form.
  const flags = await cell(app, 0, 'embargo_note')
  await expect(flags).toBeEmpty()
  await rows(app).first().getByRole('button', { name: 'Open the row' }).click()
  await expect(app.getByLabel('embargo_note')).toBeVisible({ timeout: 20_000 })
})

test('the pane holds the tables of the schema in view', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'alice@example.com')
  const pane = app.getByRole('navigation', { name: 'Schema' })
  await expect(pane.getByText('Articles')).toBeVisible({ timeout: 30_000 })
  await expect(pane.getByText('Sections')).toBeVisible()
})

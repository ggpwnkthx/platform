/** The privileges of one role, over every table: PostgreSQL's own answer, in a matrix. */
import { expect, go, rows, signInAs, test } from './support.ts'

test.describe.configure({ mode: 'serial' })

test('a role says what it may do with every table', async ({ app }) => {
  await go(app, '/roles/newsroom_writer')
  await signInAs(app, 'admin@example.com')
  await app.getByRole('tab', { name: 'Privileges' }).click()
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  // The matrix is of the tables of the schemas, and each privilege is marked.
  await expect(app.getByRole('columnheader', { name: 'SELECT' })).toBeVisible()
  await expect(app.getByRole('columnheader', { name: 'Row policies' })).toBeVisible()
  await expect(app.getByText('newsroom.articles')).toBeVisible()
  // The role holds SELECT on the articles, and the mark says so.
  const row = app.locator('.rdg-row').filter({ hasText: 'newsroom.articles' })
  await expect(row).toBeVisible()
  await expect(row.locator('.kit-privilege[data-held="all"]').first()).toBeVisible()
})

test('the policies that bind the role are said', async ({ app }) => {
  await go(app, '/roles/newsroom_writer')
  await signInAs(app, 'admin@example.com')
  await app.getByRole('tab', { name: 'Privileges' }).click()
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  // The writer's own policy on the articles binds the role.
  await expect(app.getByText('own_articles')).toBeVisible({ timeout: 20_000 })
})

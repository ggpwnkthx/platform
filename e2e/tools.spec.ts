/** The list's own controls: the search, the filter, the sort and the grouping. */
import { expect, go, rows, signInAs, test } from './support.ts'

test.describe.configure({ mode: 'serial' })

test('the rows are filtered by, and the condition is said in the address', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  await app.getByRole('button', { name: /^Filter 0$/ }).click()
  await app.getByLabel('Column', { exact: true }).selectOption('status')
  await app.getByLabel('Is', { exact: true }).selectOption('eq')
  await app.getByLabel('Value', { exact: true }).fill('published')
  await app.getByRole('button', { name: 'Add the condition' }).click()
  // The condition is a pill of its own, and the address says it.
  await expect(app.locator('.kit-tools .kit-pill')).toContainText('status is published')
  expect(decodeURIComponent(app.url())).toContain('"op":"eq"')
  // Every row that is left is the one the condition asks for.
  await expect(app.locator('.rdg-row').first()).toContainText('published')
  // The filter is closed of itself: the condition is added, and the rows are read again.
})

test('a condition is taken away, and the rows come back', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  await app.getByRole('button', { name: /^Filter 0$/ }).click()
  await app.getByLabel('Column', { exact: true }).selectOption('status')
  await app.getByLabel('Value', { exact: true }).fill('published')
  await app.getByRole('button', { name: 'Add the condition' }).click()
  await expect(app.locator('.kit-tools .kit-pill')).toHaveCount(1)
  await app.getByRole('button', { name: 'Take it away' }).click()
  await expect(app.locator('.kit-tools .kit-pill')).toHaveCount(0)
  expect(decodeURIComponent(app.url())).not.toContain('filter')
})

test('the rows are sorted by, and the sort is said in the address', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  await app.getByRole('button', { name: /^Sort 0$/ }).click()
  await app.getByRole('menuitem', { name: /^Headline/ }).click()
  await expect(app.getByRole('button', { name: /^Sort 1$/ })).toBeVisible()
  expect(decodeURIComponent(app.url())).toContain('-title')
})

test('a column has a menu of its own, in its head', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  await app.getByRole('button', { name: 'More' }).first().click()
  await app.getByRole('menuitem', { name: 'Sort by this column' }).click()
  // The column is sorted by, and the sort is said in the address.
  expect(decodeURIComponent(app.url())).toContain('-title')
})

test('the rows are searched for, and the search is said in the address', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  await app.getByLabel('Search the rows').fill('budget')
  // The search is said in the address, and the rows are read again.
  await expect.poll(() => decodeURIComponent(app.url())).toContain('budget')
  await expect(app.locator('.rdg-row').first()).toContainText('budget', { timeout: 20_000 })
})

test('the rows are filtered by a group of any, and the group is said in the address', async ({
  app,
}) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  // How many rows the table holds, before any condition is said.
  const all = await app.locator('.kit-note').first().textContent()
  await app.getByRole('button', { name: /^Filter 0$/ }).click()
  await app.getByLabel('Column', { exact: true }).selectOption('status')
  await app.getByLabel('Value', { exact: true }).fill('published')
  await app.getByRole('button', { name: 'Add the condition' }).click()
  // The second condition of the same group: one of them is enough.
  await app.getByRole('button', { name: /^Filter 1$/ }).click()
  await app.getByLabel('Column', { exact: true }).selectOption('status')
  await app.getByLabel('Is', { exact: true }).selectOption('neq')
  await app.getByLabel('Value', { exact: true }).fill('published')
  await app.getByRole('button', { name: 'Add the condition' }).click()
  // The group asks any one of its conditions: the rows of both are left.
  await app.getByRole('button', { name: /^Filter 2$/ }).click()
  await app.getByLabel('Match', { exact: true }).selectOption('any')
  await expect(app.locator('.kit-tools .kit-pill')).toHaveCount(2)
  expect(decodeURIComponent(app.url())).toContain('"any":true')
  // One of the two conditions is enough, and every row is one of them: the count of the
  // rows is the count of the table.
  await expect.poll(async () => app.locator('.kit-note').first().textContent()).toBe(all)
})

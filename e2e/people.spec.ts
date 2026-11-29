/** The three people: the administrator, alice and bob, each as themselves. */
import type { Page } from '@playwright/test'
import { expect, go, rows, signInAs, statement, test, values } from './support.ts'

test.describe.configure({ mode: 'serial' })

/** Signs out, so that the next person may sign in: the session lives in memory. */
const signOut = async (app: Page) => {
  await app.getByRole('button', { name: /^[A-Z]{2}$/ }).click()
  await app.getByRole('menuitem', { name: 'Sign out' }).click()
}

test('bob writes a row, as himself', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'bob@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  // A new row is an INSERT, and it is shown before it runs.
  await app.getByRole('button', { name: 'Add a row' }).click()
  await expect(app.getByLabel('Headline')).toBeVisible({ timeout: 20_000 })
  await app.getByLabel('Headline').fill('A story written in the browser')
  await expect.poll(async () => statement(app)).toContain('INSERT INTO "newsroom"."articles"')
  await expect.poll(async () => await values(app)).toContain('A story written in the browser')
  await app.getByRole('button', { name: 'Insert' }).click()
  // The row is written: the grid holds it, and the newest row is first.
  await expect(rows(app).first()).toBeVisible({ timeout: 20_000 })
  await expect(app.locator('.rdg-row').first()).toContainText('A story written in the browser')
})

test('a row is deleted, and the statement is shown before it runs', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'bob@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  await rows(app).first().getByRole('button', { name: 'Open the row' }).click()
  await expect(app.getByLabel('Headline')).toBeVisible({ timeout: 20_000 })
  await app.getByRole('button', { name: 'Delete' }).click()
  await expect.poll(async () => statement(app)).toContain('DELETE FROM "newsroom"."articles"')
  await app.getByRole('button', { name: 'Delete the row' }).click()
  await expect(rows(app).first()).toBeVisible({ timeout: 20_000 })
})

test('alice may not write a row she does not own, and PostgreSQL says so', async ({ app }) => {
  await signOut(app)
  // The newest writer first: the rows of bob's come before the rows of alice's.
  await go(app, '/newsroom.articles?sort=-created_by')
  await signInAs(app, 'alice@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  // A row of bob's: alice may read it, and she may not write it.
  await rows(app).first().getByRole('button', { name: 'Open the row' }).click()
  await expect(app.getByLabel('Headline')).toBeVisible({ timeout: 20_000 })
  await app.getByRole('button', { name: 'Delete' }).click()
  await expect.poll(async () => statement(app)).toContain('DELETE FROM "newsroom"."articles"')
  await app.getByRole('button', { name: 'Delete the row' }).click()
  // The refusal is the platform's own: PostgreSQL deleted no row for her.
  const refusal = app.locator('[data-refusal]')
  await expect(refusal).toBeVisible({ timeout: 20_000 })
  await expect(refusal).toContainText('changed no row')
})

test('a row PostgreSQL refuses is said with its SQLSTATE', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'alice@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  await app.getByRole('button', { name: 'Add a row' }).click()
  await expect(app.getByLabel('Headline')).toBeVisible({ timeout: 20_000 })
  // The headline is held to a hundred and twenty characters, and PostgreSQL says so.
  await app.getByLabel('Headline').fill('x'.repeat(200))
  await app.getByRole('button', { name: 'Insert' }).click()
  const refusal = app.locator('[data-refusal]')
  await expect(refusal).toBeVisible({ timeout: 20_000 })
  await expect(refusal).toContainText('23514')
})

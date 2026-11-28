/** The views: the same rows, as a grid, as cards, as columns, and one at a time. */
import { expect, go, signInAs, statement, test, values } from './support.ts'

test.describe.configure({ mode: 'serial' })

const as = async (app: import('@playwright/test').Page, kind: string) => {
  await app.getByRole('button', { name: 'As grid' }).click()
  await app.getByRole('menuitem', { name: kind }).click()
}

test('the rows are shown as cards of text', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await as(app, 'gallery')
  await expect(app.locator('.kit-gallery__card').first()).toBeVisible({ timeout: 30_000 })
  // A card names itself by its first column, and holds the rest as text.
  await expect(app.locator('.kit-gallery__name').first()).not.toBeEmpty()
  await expect(app.locator('.kit-gallery__field').first()).toBeVisible()
})

test('the rows are shown as columns, and a card is moved', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  // The rows are grouped by their status, and the cards are moved between the columns.
  await app.getByRole('button', { name: 'Group by' }).click()
  await app.getByRole('menuitem', { name: 'status' }).click()
  await as(app, 'kanban')
  await expect(app.locator('.kit-kanban__column').first()).toBeVisible({ timeout: 30_000 })
  await expect(app.locator('.kit-kanban__head').first()).toContainText('draft')
  const card = app.locator('.kit-kanban__card').first()
  await card.getByRole('button', { name: 'Move to' }).click()
  await app.getByRole('menuitem', { name: 'review' }).click()
  // The move is a change to the row, shown before it runs.
  await expect.poll(() => statement(app)).toContain('UPDATE')
  await expect.poll(() => values(app)).toContain('review')
})

test('the rows are shown one at a time, and the reader steps through them', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await as(app, 'form')
  await expect(app.locator('.kit-formview__field').first()).toBeVisible({ timeout: 30_000 })
  await expect(app.locator('.kit-formview')).toContainText('1 of')
  await app.getByRole('button', { name: 'Next' }).click()
  await expect(app.locator('.kit-formview')).toContainText('2 of')
})

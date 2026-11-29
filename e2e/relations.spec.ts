/** A relation: the cell says the name of the row it points at, not its key. */
import { cell, expect, go, rows, signInAs, test } from './support.ts'

test.describe.configure({ mode: 'serial' })

test('a relation says the name of the row it points at', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  // The section column points at a row of another table; the cell says its name.
  const section = await cell(app, 0, 'section')
  await expect(section).not.toBeEmpty({ timeout: 20_000 })
  await expect(section).toContainText(
    /Politics|City|Business|Culture|Sport|Science|Opinion|Weather/
  )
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

test('a row is made in place, and the row that points at it is written in the same statement', async ({
  app,
}) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await rows(app).first().getByRole('button', { name: 'Open the row' }).click()
  await expect(app.getByLabel('Headline')).toBeVisible({ timeout: 20_000 })
  await app.getByRole('button', { name: 'A new section' }).click()
  await app.getByLabel('name').fill('A desk of its own')
  // The new row's id never leaves the statement, and the row that points at it is written
  // in the same breath, under the version the reader saw.
  const said = async () => (await app.locator('[data-statement] pre').allTextContents()).join('\n')
  await expect
    .poll(async () => await said())
    .toContain('WITH made AS (INSERT INTO "newsroom"."sections"')
  await expect
    .poll(async () => await said())
    .toContain('UPDATE "newsroom"."articles" SET "section"')
})

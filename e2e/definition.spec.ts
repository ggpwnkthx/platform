/** The definition of a table: what it is, and what holds it. */
import { check, closeChange, expect, go, rows, signInAs, statement, test } from './support.ts'

test.describe.configure({ mode: 'serial' })

test('a table is made, and the statement is shown before it runs', async ({ app }) => {
  await go(app, '/schemas/newsroom')
  await signInAs(app, 'admin@example.com')
  await app.getByRole('tab', { name: 'Tables' }).click()
  await app.getByRole('button', { name: 'Add a table' }).click()
  const drawer = app.getByRole('dialog')
  await drawer.getByLabel('Name', { exact: true }).fill('desks')
  await drawer.getByLabel('Note').fill('The desks the stories are filed under.')
  // The table is made, and its note is written with it.
  await expect.poll(() => statement(app)).toContain('platform.create_table')
  await expect.poll(() => statement(app)).toContain('COMMENT ON TABLE')
  await app.getByRole('button', { name: 'Run' }).click()
  await expect(app.locator('[data-standing="ran"]')).toBeVisible({ timeout: 20_000 })
  await closeChange(app)
  await expect(rows(app).getByRole('gridcell', { name: 'desks', exact: true })).toHaveCount(1)
})

test('a table is renamed, and what was said of it comes with it', async ({ app }) => {
  await go(app, '/schemas/newsroom/desks')
  await signInAs(app, 'admin@example.com')
  // The table's own definition: the change is of the table itself.
  await app.getByRole('tab', { name: 'Definition' }).click()
  await rows(app).getByRole('gridcell', { name: 'desks', exact: true }).click()
  const drawer = app.getByRole('dialog')
  await drawer.getByLabel('Name', { exact: true }).fill('editors')
  // The rename comes first: what was said of the table comes with it.
  await expect.poll(() => statement(app)).toContain('RENAME TO "editors"')
  await app.getByRole('button', { name: 'Run' }).click()
  await expect(app.locator('[data-standing="ran"]')).toBeVisible({ timeout: 20_000 })
  await closeChange(app)
  await go(app, '/schemas/newsroom')
  await app.getByRole('tab', { name: 'Tables' }).click()
  await expect(rows(app).getByRole('gridcell', { name: 'editors', exact: true })).toHaveCount(1)
})

test('a constraint is made, and the statement is shown before it runs', async ({ app }) => {
  await go(app, '/schemas/newsroom/articles')
  await signInAs(app, 'admin@example.com')
  await app.getByRole('tab', { name: 'Constraints and indexes' }).click()
  await app.getByRole('button', { name: 'Add a constraint' }).click()
  const drawer = app.getByRole('dialog')
  await drawer.getByRole('button', { name: 'The columns it is over' }).click()
  await drawer.getByRole('option', { name: 'title', exact: true }).click()
  await expect.poll(() => statement(app)).toContain('ADD CONSTRAINT "articles_title_key" UNIQUE')
  await app.getByRole('button', { name: 'Run' }).click()
  await expect(app.locator('[data-standing="ran"]')).toBeVisible({ timeout: 20_000 })
  await closeChange(app)
})

test('a join table is made, with its two keys unique together', async ({ app }) => {
  await go(app, '/schemas/newsroom/articles')
  await signInAs(app, 'admin@example.com')
  await app.getByRole('tab', { name: 'Links' }).click()
  await app.getByRole('button', { name: 'Add a join table' }).click()
  const drawer = app.getByRole('dialog')
  await drawer.getByRole('button', { name: 'Referenced table' }).click()
  await drawer.getByRole('option', { name: 'tags', exact: true }).click()
  await expect.poll(() => statement(app)).toContain('CREATE UNIQUE INDEX')
  await expect.poll(() => statement(app)).toContain('FOREIGN KEY')
  await app.getByRole('button', { name: 'Run' }).click()
  await expect(app.locator('[data-standing="ran"]')).toBeVisible({ timeout: 20_000 })
  await closeChange(app)
})

test('row security is turned on, and the owner is held to it', async ({ app }) => {
  await go(app, '/schemas/newsroom/editors')
  await signInAs(app, 'admin@example.com')
  await app.getByRole('tab', { name: 'Row security' }).click()
  await expect(rows(app).first()).toBeVisible({ timeout: 20_000 })
  // The row is opened, and the change is of the table's row security.
  await rows(app).first().click()
  const drawer = app.getByRole('dialog')
  await check(drawer, 'The owner is held to it as well')
  await expect.poll(() => statement(app)).toContain('FORCE ROW LEVEL SECURITY')
  await app.getByRole('button', { name: 'Run' }).click()
  await expect(app.locator('[data-standing="ran"]')).toBeVisible({ timeout: 20_000 })
  await closeChange(app)
})

test('what is said of a table is said in its metadata', async ({ app }) => {
  await go(app, '/schemas/newsroom/articles')
  await signInAs(app, 'admin@example.com')
  await app.getByRole('tab', { name: 'Metadata' }).click()
  await expect(rows(app).first()).toBeVisible({ timeout: 20_000 })
  // The display name of the table and of its columns, as PostgreSQL holds them.
  const sayings = rows(app).getByRole('gridcell', { name: 'display_name' })
  expect(await sayings.count()).toBeGreaterThan(0)
})

test('what is said of a table may be said again', async ({ app }) => {
  await go(app, '/schemas/newsroom/articles')
  await signInAs(app, 'admin@example.com')
  await app.getByRole('tab', { name: 'Metadata' }).click()
  await expect(rows(app).first()).toBeVisible({ timeout: 20_000 })
  // The saying of the table itself: what it is called in the interface.
  const ofTable = rows(app).filter({
    has: app.getByRole('gridcell', { name: 'articles', exact: true }),
  })
  await ofTable.getByRole('gridcell', { name: 'display_name' }).click()
  const drawer = app.getByRole('dialog')
  await drawer.getByLabel('What was said').fill('Stories')
  // The saying is written to the platform's own table of sayings.
  await expect.poll(() => statement(app)).toContain('platform.item_metadata')
  await app.getByRole('button', { name: 'Run' }).click()
  await expect(app.locator('[data-standing="ran"]')).toBeVisible({ timeout: 20_000 })
  await closeChange(app)
  // And the pane calls the table by it.
  await go(app, '/newsroom.articles')
  await expect(app.getByRole('navigation', { name: 'Schema' }).getByText('Stories')).toBeVisible({
    timeout: 20_000,
  })
})

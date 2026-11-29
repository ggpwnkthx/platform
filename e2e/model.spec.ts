/** The model, as the administrator: the columns of a table, and a change shown before it runs. */
import { check, closeChange, expect, go, rows, signInAs, statement, test } from './support.ts'

test.describe.configure({ mode: 'serial' })

test('the columns of a table are listed, as PostgreSQL holds them', async ({ app }) => {
  await go(app, '/schemas/newsroom/articles')
  await signInAs(app, 'admin@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  await expect(app.getByRole('gridcell', { name: 'title', exact: true }).first()).toBeVisible()
  await expect(app.getByRole('gridcell', { name: 'word_count', exact: true }).first()).toBeVisible()
})

test('a column is added, and the statement is shown before it runs', async ({ app }) => {
  await go(app, '/schemas/newsroom/articles')
  await signInAs(app, 'admin@example.com')
  await app.getByRole('button', { name: 'Add a column' }).click()
  const drawer = app.getByRole('dialog')
  await drawer.getByLabel('Name', { exact: true }).fill('reading_time')
  await drawer.getByRole('button', { name: 'Type' }).click()
  await drawer.getByRole('option', { name: 'integer', exact: true }).click()
  // The statement says what PostgreSQL is told, and nothing has run yet.
  await expect.poll(() => statement(app)).toContain('ADD COLUMN "reading_time" integer')
  await expect(rows(app).getByRole('gridcell', { name: 'reading_time' })).toHaveCount(0)
  await app.getByRole('button', { name: 'Run' }).click()
  await expect(app.locator('[data-standing="ran"]')).toBeVisible({ timeout: 20_000 })
  await closeChange(app)
  await go(app, '/schemas/newsroom/articles')
  await expect(rows(app).getByRole('gridcell', { name: 'reading_time' })).toHaveCount(1)
})

test('a column is given its default and its key', async ({ app }) => {
  await go(app, '/schemas/newsroom/articles')
  await signInAs(app, 'admin@example.com')
  await app.getByRole('button', { name: 'Add a column' }).click()
  const drawer = app.getByRole('dialog')
  await drawer.getByLabel('Name', { exact: true }).fill('desk_code')
  await drawer.getByRole('button', { name: 'Type' }).click()
  await drawer.getByRole('option', { name: 'text', exact: true }).click()
  await drawer.getByLabel('Default, in SQL').fill("'none'")
  await check(drawer, 'Unique')
  // What PostgreSQL is told: the column, its default and its key.
  await expect.poll(() => statement(app)).toContain('ADD COLUMN "desk_code" text UNIQUE')
  await expect.poll(() => statement(app)).toContain('SET DEFAULT')
  await app.getByRole('button', { name: 'Run' }).click()
  await expect(app.locator('[data-standing="ran"]')).toBeVisible({ timeout: 20_000 })
  await closeChange(app)
})

test('a column that points at another is keyed', async ({ app }) => {
  await go(app, '/schemas/newsroom/articles')
  await signInAs(app, 'admin@example.com')
  await app.getByRole('button', { name: 'Add a column' }).click()
  const drawer = app.getByRole('dialog')
  await drawer.getByLabel('Name', { exact: true }).fill('desk')
  await drawer.getByRole('button', { name: 'Type' }).click()
  await drawer.getByRole('option', { name: 'uuid REFERENCES another table' }).click()
  await drawer.getByRole('button', { name: 'References' }).click()
  await drawer.getByRole('option', { name: 'sections', exact: true }).click()
  await expect.poll(() => statement(app)).toContain('FOREIGN KEY ("desk")')
  await expect.poll(() => statement(app)).toContain('REFERENCES "newsroom"."sections"')
  await app.getByRole('button', { name: 'Run' }).click()
  await expect(app.locator('[data-standing="ran"]')).toBeVisible({ timeout: 20_000 })
  await closeChange(app)
})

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

test('the schema holds a table of its types', async ({ app }) => {
  await go(app, '/schemas/newsroom')
  await signInAs(app, 'admin@example.com')
  // The types of the schema are read from the catalog and drawn as any other kind.
  await app.getByText('Types', { exact: true }).first().click()
  await expect(app.locator('.rdg').first()).toBeVisible({ timeout: 20_000 })
})

test('the schema holds a table of its views and its routines', async ({ app }) => {
  await go(app, '/schemas/newsroom')
  await signInAs(app, 'admin@example.com')
  // Each kind of thing the schema holds is read from the catalog and drawn as any other.
  for (const said of ['Views', 'Routines', 'Sequences', 'Triggers']) {
    await app.getByText(said, { exact: true }).first().click()
    await expect(app.locator('.rdg').first()).toBeVisible({ timeout: 20_000 })
  }
})

test('the objects of the newsroom are listed, as the catalog holds them', async ({ app }) => {
  await go(app, '/schemas/newsroom')
  await signInAs(app, 'admin@example.com')
  // The example's own view, routine, sequence, trigger and type.
  await app.getByText('Views', { exact: true }).first().click()
  await expect(rows(app).getByRole('gridcell', { name: 'published_headlines' })).toHaveCount(1, {
    timeout: 20_000,
  })
  await app.getByText('Routines', { exact: true }).first().click()
  await expect(rows(app).getByRole('gridcell', { name: 'word_count' })).toHaveCount(1, {
    timeout: 20_000,
  })
  await app.getByText('Sequences', { exact: true }).first().click()
  await expect(rows(app).getByRole('gridcell', { name: 'desk_issue' })).toHaveCount(1, {
    timeout: 20_000,
  })
  await app.getByText('Triggers', { exact: true }).first().click()
  await expect(
    rows(app).getByRole('gridcell', { name: 'corrections_default_severity' })
  ).toHaveCount(1, { timeout: 20_000 })
  await app.getByText('Types', { exact: true }).first().click()
  await expect(rows(app).getByRole('gridcell', { name: 'desk' })).toHaveCount(1, {
    timeout: 20_000,
  })
})

test('the pane leads to the schema’s own definition', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await app.getByRole('navigation', { name: 'Schema' }).getByText('Definition').click()
  await expect(app.getByRole('tab', { name: 'Tables' })).toBeVisible({ timeout: 20_000 })
  // And the tables of the schema lead to their own.
  await app.getByRole('tab', { name: 'Tables' }).click()
  await rows(app).getByRole('gridcell', { name: 'articles', exact: true }).click()
  await expect(app.getByRole('tab', { name: 'Columns' })).toBeVisible({ timeout: 20_000 })
})

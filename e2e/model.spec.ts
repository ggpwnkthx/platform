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
  // The chooser's name is its label and what it holds, so the name is said exactly.
  await drawer.getByRole('button', { name: /^Type/ }).click()
  await drawer.getByRole('option', { name: 'uuid REFERENCES another table' }).click()
  await drawer.getByRole('button', { name: /^References/ }).click()
  await drawer.getByRole('option', { name: 'sections', exact: true }).click()
  await expect.poll(() => statement(app)).toContain('FOREIGN KEY ("desk")')
  await expect.poll(() => statement(app)).toContain('REFERENCES "newsroom"."sections"')
  await app.getByRole('button', { name: 'Run' }).click()
  await expect(app.locator('[data-standing="ran"]')).toBeVisible({ timeout: 20_000 })
  await closeChange(app)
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

/** Access, as the administrator: the roles, and what is held on a table. */
import { closeChange, expect, go, rows, signInAs, statement, test } from './support.ts'

test.describe.configure({ mode: 'serial' })

test('the roles are listed, as PostgreSQL holds them', async ({ app }) => {
  await go(app, '/roles')
  await signInAs(app, 'admin@example.com')
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  await expect(app.getByRole('gridcell', { name: 'newsroom_writer', exact: true })).toBeVisible()
})

test('the privileges of a table are marked, in PostgreSQL’s own words', async ({ app }) => {
  await go(app, '/schemas/newsroom/articles')
  await signInAs(app, 'admin@example.com')
  await app.getByRole('tab', { name: 'Privileges' }).click()
  await expect(rows(app).first()).toBeVisible({ timeout: 30_000 })
  // The mark is the privilege's own: a full disc for the whole of the table.
  await expect(app.getByText('SELECT', { exact: true }).first()).toBeVisible()
  await expect(app.locator('.kit-privilege[data-held="all"]').first()).toBeVisible()
})

test('a privilege is granted, and the statement is shown before it runs', async ({ app }) => {
  await go(app, '/schemas/newsroom/articles')
  await signInAs(app, 'admin@example.com')
  await app.getByRole('tab', { name: 'Privileges' }).click()
  await app.getByRole('button', { name: 'Add a privilege' }).click()
  const drawer = app.getByRole('dialog')
  await drawer.getByLabel('Privilege').selectOption('TRIGGER')
  await drawer.getByRole('button', { name: 'Role' }).click()
  await drawer.getByRole('option', { name: 'newsroom_writer', exact: true }).click()
  await expect.poll(() => statement(app)).toContain('GRANT TRIGGER')
  await expect.poll(() => statement(app)).toContain('"newsroom_writer"')
  await app.getByRole('button', { name: 'Run' }).click()
  await expect(app.locator('[data-standing="ran"]')).toBeVisible({ timeout: 20_000 })
})

test('the grants that are not on a table are held as PostgreSQL holds them', async ({ app }) => {
  await go(app, '/roles/newsroom_reader')
  await signInAs(app, 'admin@example.com')
  // What a role is given on the things made later.
  await app.getByText('Default grants', { exact: true }).first().click()
  await expect(app.locator('.rdg').first()).toBeVisible({ timeout: 20_000 })
  await go(app, '/schemas/newsroom')
  // What is granted on the things that are not tables.
  await app.getByText('Object grants', { exact: true }).first().click()
  await expect(app.locator('.rdg').first()).toBeVisible({ timeout: 20_000 })
})

test('a default grant is given, and the statement is shown before it runs', async ({ app }) => {
  await go(app, '/roles/newsroom_reader')
  await signInAs(app, 'admin@example.com')
  await app.getByText('Default grants', { exact: true }).first().click()
  await app.getByRole('button', { name: 'Add a default grant' }).click()
  const drawer = app.getByRole('dialog')
  await drawer.getByLabel('Objects').selectOption('SEQUENCES')
  await drawer.getByLabel('Privilege').fill('USAGE')
  await drawer.getByLabel('Grantee').fill('newsroom_writer')
  // The statement is ALTER DEFAULT PRIVILEGES, as PostgreSQL writes it.
  await expect.poll(() => statement(app)).toContain('ALTER DEFAULT PRIVILEGES')
  await expect.poll(() => statement(app)).toContain('FOR ROLE "newsroom_reader"')
  await expect.poll(() => statement(app)).toContain('ON SEQUENCES')
})

test('a grant on an object is given, and the statement is shown before it runs', async ({
  app,
}) => {
  await go(app, '/schemas/newsroom')
  await signInAs(app, 'admin@example.com')
  await app.getByText('Object grants', { exact: true }).first().click()
  await app.getByRole('button', { name: 'Add a grant' }).click()
  const drawer = app.getByRole('dialog')
  await drawer.getByLabel('Kind').selectOption('SEQUENCE')
  await drawer.getByLabel('Object').fill('newsroom.desk_issue')
  await drawer.getByLabel('Privilege').fill('USAGE')
  await drawer.getByLabel('Grantee').fill('newsroom_reader')
  // The statement is a GRANT on the object, with its schema and name quoted.
  await expect.poll(() => statement(app)).toContain('GRANT USAGE ON SEQUENCE')
  await expect.poll(() => statement(app)).toContain('"newsroom"."desk_issue"')
})

test('a privilege is given on chosen columns, and the statement says so', async ({ app }) => {
  await go(app, '/schemas/newsroom/articles')
  await signInAs(app, 'admin@example.com')
  await app.getByRole('tab', { name: 'Privileges' }).click()
  await app.getByRole('button', { name: 'Add a privilege' }).click()
  const drawer = app.getByRole('dialog')
  await drawer.getByLabel('Privilege').selectOption('UPDATE')
  await drawer.getByRole('button', { name: 'Role' }).click()
  await drawer.getByRole('option', { name: 'newsroom_writer', exact: true }).click()
  await drawer.getByLabel('What it holds').selectOption('columns')
  await drawer.getByRole('button', { name: 'The columns it is limited to' }).click()
  await drawer.getByRole('option', { name: 'title', exact: true }).click()
  // The privilege is given on the columns named, and on no others.
  await expect.poll(() => statement(app)).toContain('GRANT UPDATE ("title")')
  await app.getByRole('button', { name: 'Run' }).click()
  await expect(app.locator('[data-standing="ran"]')).toBeVisible({ timeout: 20_000 })
  await closeChange(app)
})

test('a policy is changed, and both statements are shown', async ({ app }) => {
  await go(app, '/schemas/newsroom/articles')
  await signInAs(app, 'admin@example.com')
  await app.getByRole('tab', { name: 'Policies' }).click()
  await expect(rows(app).first()).toBeVisible({ timeout: 20_000 })
  await rows(app).first().click()
  const drawer = app.getByRole('dialog')
  await drawer.getByLabel('USING').fill('created_by = session_user')
  // The policy is taken away and made again, and the reader sees both.
  await expect.poll(() => statement(app)).toContain('DROP POLICY')
  await expect.poll(() => statement(app)).toContain('CREATE POLICY')
  await app.getByRole('button', { name: 'Run' }).click()
  await expect(app.locator('[data-standing="ran"]')).toBeVisible({ timeout: 20_000 })
  await closeChange(app)
})

test('the privileges of the schema are held as PostgreSQL holds them', async ({ app }) => {
  await go(app, '/schemas/newsroom')
  await signInAs(app, 'admin@example.com')
  await app.getByRole('tab', { name: 'Privileges' }).click()
  await expect(app.locator('.rdg').first()).toBeVisible({ timeout: 20_000 })
})

test('the privileges of the database are held as PostgreSQL holds them', async ({ app }) => {
  await go(app, '/database')
  await signInAs(app, 'admin@example.com')
  await app.getByRole('tab', { name: 'Privileges' }).click()
  await expect(app.locator('.rdg').first()).toBeVisible({ timeout: 20_000 })
})

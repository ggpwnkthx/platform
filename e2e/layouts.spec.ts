/** Layouts: a layout is saved in PostgreSQL's own table, and the pane says who may see it. */
import { expect, go, signInAs, statement, test, values } from './support.ts'

test.describe.configure({ mode: 'serial' })

test('a layout is saved, and the statement says what PostgreSQL is told', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await app.getByRole('button', { name: 'Save this layout' }).click()
  await app.getByLabel('Name').fill('The desk grid')
  await app.getByLabel('Shared with').fill('newsroom_reader')
  // The statement is shown before it runs: nothing is autosaved.
  await expect.poll(() => statement(app)).toContain('INSERT INTO platform.layouts')
  await expect.poll(() => values(app)).toContain('newsroom_reader')
  await app.getByRole('button', { name: 'Run' }).click()
  await expect(app.locator('[data-standing="ran"]')).toBeVisible({ timeout: 20_000 })
})

test('the pane lists the layout, and says who may see it', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  const pane = app.getByRole('navigation', { name: 'Schema' })
  await expect(pane.getByText('The desk grid')).toBeVisible({ timeout: 20_000 })
  await expect(pane.getByText('shared with newsroom_reader')).toBeVisible()
})

test('a layout that is saved is in the address when it is opened', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  const pane = app.getByRole('navigation', { name: 'Schema' })
  await expect(pane.getByText('The desk grid')).toBeVisible({ timeout: 20_000 })
  // The change that saved it is still in view, in the drawer; the reader closes it.
  const drawer = app.getByRole('dialog')
  if (await drawer.count()) await drawer.getByRole('button', { name: 'Cancel' }).click()
  await pane.getByRole('link', { name: /The desk grid/ }).click()
  await expect.poll(() => decodeURIComponent(app.url())).toContain('view=')
})

test('a layout is shared, and the statement says what PostgreSQL is told', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  const pane = app.getByRole('navigation', { name: 'Schema' })
  await pane.getByRole('button', { name: 'Share' }).first().click()
  await app.getByLabel('Shared with').fill('sales')
  // The change is shown before it runs: the layout is written under the version it had.
  await expect.poll(() => statement(app)).toContain('UPDATE platform.layouts')
  await expect.poll(() => values(app)).toContain('sales')
  await app.getByRole('button', { name: 'Run' }).click()
  await expect(app.locator('[data-standing="ran"]')).toBeVisible({ timeout: 20_000 })
  // The pane says who may see it now.
  await expect(pane.getByText('shared with sales')).toBeVisible({ timeout: 20_000 })
})

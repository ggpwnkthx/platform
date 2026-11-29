/** The database and the activity: what PostgreSQL holds, and what was done. */
import { expect, go, signInAs, test } from './support.ts'

test('the session of the reader is shown, as PostgreSQL holds it', async ({ app }) => {
  await go(app, '/database')
  await signInAs(app, 'admin@example.com')
  await expect(app.locator('.kit-note').first()).toContainText('admin@example.com', {
    timeout: 30_000,
  })
  // The sessions on the database are listed: what another role runs is shown to that role.
  await expect(app.getByRole('columnheader', { name: 'Session' })).toBeVisible()
})

test('the tables are by size, as PostgreSQL counts them', async ({ app }) => {
  await go(app, '/database')
  await signInAs(app, 'admin@example.com')
  await app.getByRole('tab', { name: 'Tables, by size' }).click()
  await expect(app.getByRole('columnheader', { name: 'Table' })).toBeVisible({ timeout: 30_000 })
  // The upkeep of a table is a statement, and it is shown before it runs. The dev mode's
  // PostgreSQL keeps no statistics of its own, so its tables are not counted here.
  await expect(app.locator('.kit-note').last()).toContainText('VACUUM')
})

test('the extensions of the database are shown, as the server offers them', async ({ app }) => {
  await go(app, '/database')
  await signInAs(app, 'admin@example.com')
  await app.getByRole('tab', { name: 'Extensions' }).click()
  await expect(app.getByRole('columnheader', { name: 'Extension' })).toBeVisible({
    timeout: 30_000,
  })
  await expect(app.locator('.rdg-row').first()).toContainText('plpgsql')
})

test('what was done is shown, as the schema owner may read it', async ({ app }) => {
  await go(app, '/activity/newsroom')
  await signInAs(app, 'admin@example.com')
  await expect(app.getByRole('columnheader', { name: 'What' })).toBeVisible({ timeout: 30_000 })
  await expect(app.locator('.rdg-row').first()).toContainText('newsroom.articles')
})

/** The links of a row: the rows it is linked to are read, and a link is a difference. */
import { expect, go, rows, signInAs, test } from './support.ts'

test.describe.configure({ mode: 'serial' })

test('a row shows what it is linked to', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signInAs(app, 'admin@example.com')
  await rows(app).first().getByRole('button', { name: 'Open the row' }).click()
  // The articles are linked to their tags: the field is in the row's form.
  await expect(app.locator('.kit-field__label', { hasText: /tag/i }).first()).toBeVisible({
    timeout: 30_000,
  })
})

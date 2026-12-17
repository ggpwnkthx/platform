import { expect, test } from './fixtures.ts'

/**
 * The page starts from the database the build installed (`packages/ui/vite.ts`) instead of
 * installing the SQL again in every page it opens. A build that stopped writing that
 * database would pass every other check, and only be slow, so this says it is there.
 */
test('the page starts from the database the build installed', async ({ page }) => {
  const asked = page.waitForResponse((response) =>
    /platform-dev-[0-9a-f]{32}\.gz$/.test(new URL(response.url()).pathname)
  )
  await page.goto('/')
  const database = await asked
  expect(database.status()).toBe(200)
  // The database, and not the page's own document, which a host answers with for what is not there.
  expect((await database.body()).length).toBeGreaterThan(1_000_000)
  await expect(page.getByRole('button', { name: /alice@example\.com/ })).toBeVisible()
})

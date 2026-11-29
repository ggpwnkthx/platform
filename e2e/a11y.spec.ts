import AxeBuilder from '@axe-core/playwright'
import { expect, go, signInAs, test } from './support.ts'

/**
 * Accessibility, as the administrator: every surface is read by axe, and what axe finds is
 * a failure of the test. The pages are the surfaces of the studio: the sign-in, the rows of
 * a table, one row, the model of a schema and of a table, the roles, the SQL page, the
 * activity, the database, and the other ways of showing the rows.
 */
const surfaces: [string, string][] = [
  ['the rows of a table', '/newsroom.articles'],
  ['the model of a schema', '/schemas/newsroom'],
  ['the model of a table', '/schemas/newsroom/articles'],
  ['the roles', '/roles'],
  ['the SQL page', '/sql'],
  ['the activity', '/activity/newsroom'],
  ['the database', '/database'],
]

test.describe.configure({ mode: 'serial' })

for (const [name, path] of surfaces) {
  test(`${name} is accessible`, async ({ app }) => {
    await go(app, path)
    await signInAs(app, 'admin@example.com')
    await expect(app.locator('main').first()).toBeVisible({ timeout: 30_000 })
    const findings = await new AxeBuilder({ page: app }).analyze()
    const violations = findings.violations.map(
      (one) =>
        `${one.id} (${one.impact}): ${one.help} — ${one.nodes
          .map((node) => node.target.join(' '))
          .slice(0, 3)
          .join(', ')}`
    )
    expect(violations, `axe found on ${name}`).toEqual([])
  })
}

test('the sign-in is accessible', async ({ browser, baseURL }) => {
  // A page of its own: the session lives in the page's memory, so a new page is signed out.
  const context = await browser.newContext()
  const page = await context.newPage()
  await page.goto(`${baseURL}/#/newsroom.articles`)
  await expect(page.getByRole('button', { name: 'admin@example.com' })).toBeVisible({
    timeout: 60_000,
  })
  const findings = await new AxeBuilder({ page }).analyze()
  expect(
    findings.violations.map((one) => `${one.id}: ${one.help}`),
    'axe found on the sign-in'
  ).toEqual([])
  await context.close()
})

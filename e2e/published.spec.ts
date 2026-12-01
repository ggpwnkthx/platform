import { expect, test } from './fixtures.ts'

test('the published site carries no in-page PostgreSQL and is served under a strict policy', async ({
  page,
  request,
}) => {
  const response = await request.get('/')
  const policy = response.headers()['content-security-policy'] ?? ''
  expect(policy).toContain("script-src 'self';")
  expect(policy).toContain("style-src 'self';")
  expect(policy).not.toContain('unsafe')
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Sign in with your organization' })).toBeVisible()
  const scripts = await page
    .locator('script[src]')
    .evaluateAll((all) => all.map((s) => (s as HTMLScriptElement).src))
  for (const src of scripts) {
    const code = await (await request.get(src)).text()
    // Nothing of packages/*/dev: not PGlite, not the dev mode's people or the one it keeps.
    for (const dev of ['pglite', 'platform.dev.person', 'PostgreSQL runs inside this page'])
      expect(code).not.toContain(dev)
  }
})

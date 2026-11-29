import { address, expect, go, rows, test } from './support.ts'
import AxeBuilder from '@axe-core/playwright'

test.describe.configure({ mode: 'serial' })
const signIn = (page: import('@playwright/test').Page) =>
  page.getByRole('button', { name: 'Sign in' })

test('the published site signs in through the issuer and returns to the page asked for', async ({
  app,
}) => {
  await go(app, '/newsroom.articles')
  await signIn(app).click()
  await expect(app.getByRole('columnheader', { name: 'Headline' })).toBeVisible({ timeout: 30_000 })
  expect(address(app)).toContain('#/newsroom.articles')
  // The rows arrived over a WebSocket, through the relay, from PostgreSQL's own protocol.
  await expect.poll(() => rows(app).count(), { timeout: 20_000 }).toBeGreaterThan(0)
})

test('the token lives in memory: a reload starts signed out', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await app.reload()
  await expect(signIn(app)).toBeVisible()
})

test('the published site carries no in-page PostgreSQL', async ({ request }) => {
  const page = await (await request.get('/')).text()
  const script = page.match(/assets\/index-[^"]+\.js/)![0]
  expect(await (await request.get(`/${script}`)).text()).not.toContain('pglite')
  const headers = (await request.get('/')).headers()
  expect(headers['content-security-policy']).toContain("script-src 'self';")
})

test('the published site is served with the strict policy', async ({ request }) => {
  const headers = (await request.get('/')).headers()
  const policy = headers['content-security-policy']
  expect(policy, 'the site has no Content-Security-Policy').toBeTruthy()
  // The styles are files: no style is written into the document.
  expect(policy).toContain("style-src 'self'")
  expect(policy).not.toContain('unsafe-inline')
  // The scripts are the site's own: nothing is compiled, and nothing is fetched elsewhere.
  expect(policy).toContain("script-src 'self'")
  expect(policy).not.toContain("'unsafe-eval'")
  // The published site carries no PostgreSQL at all, so it may compile nothing.
  expect(policy).not.toContain('wasm-unsafe-eval')
  expect(policy).toContain("object-src 'none'")
  expect(policy).toContain("frame-ancestors 'none'")
  expect(policy).toContain("base-uri 'none'")
  expect(policy).toContain("form-action 'self'")
  expect(policy).toContain("img-src 'self'")
  expect(policy).not.toContain('data:')
  // And the rest of the headers the site is served with.
  expect(headers['x-content-type-options']).toBe('nosniff')
  expect(headers['referrer-policy']).toBe('no-referrer')
  expect(headers['x-frame-options']).toBe('DENY')
  expect(headers['strict-transport-security']).toContain('max-age=')
})

/**
 * The row of a table, read by axe. The tag is `@row`: this page is the one whose a name was
 * computed from a control's own descendant, which crashed Firefox's renderer. The chooser
 * says its name in one string now, and the check is made in both browsers.
 */
test('a row is accessible, and the change under it is too @row', async ({ app }) => {
  await go(app, '/newsroom.articles')
  await signIn(app).click()
  await expect(app.getByRole('columnheader', { name: 'Headline' })).toBeVisible({ timeout: 30_000 })
  await app.getByRole('button', { name: 'Open the row' }).first().click()
  await expect(app.getByLabel('Headline')).toBeVisible({ timeout: 30_000 })
  const findings = await new AxeBuilder({ page: app }).analyze()
  expect(
    findings.violations.map(
      (one) =>
        `${one.id}: ${one.help} — ${one.nodes
          .map((node) => `${node.target.join(' ')} ${node.failureSummary?.split('\n')[1] ?? ''}`)
          .slice(0, 4)
          .join(' | ')}`
    ),
    'axe found on the row'
  ).toEqual([])
})

test('the published page breaks no rule of the policy', async ({ browser, baseURL }) => {
  // A page of its own: the session lives in the page's memory, so a new page is signed out.
  const context = await browser.newContext()
  const page = await context.newPage()
  await page.addInitScript(() => {
    const refusals: string[] = []
    ;(window as unknown as { __refusals?: string[] }).__refusals = refusals
    document.addEventListener('securitypolicyviolation', (event) => {
      refusals.push(`${event.violatedDirective}: ${event.blockedURI}`)
    })
  })
  await page.goto(`${baseURL}/#/newsroom.articles`)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('columnheader', { name: 'Headline' })).toBeVisible({
    timeout: 30_000,
  })
  const refusals = await page.evaluate(
    () => (window as unknown as { __refusals?: string[] }).__refusals ?? []
  )
  expect(refusals, 'the page broke the policy').toEqual([])
  await context.close()
})

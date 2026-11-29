import { expect, go, test } from './support.ts'

/**
 * The security of the page, in a browser: the policy it is served with, the violations it
 * raises (it must raise none), and the places a reader may be sent.
 *
 * The policy is checked twice: as the headers the site is served with (in the published
 * suite), and as the events the page itself reports. A page that breaks the policy is not
 * the page we built.
 */

/** Collects the policy's own refusals, in the page, from the first script it runs. */
const watch = async (page: import('@playwright/test').Page) => {
  await page.addInitScript(() => {
    const refusals: string[] = []
    ;(window as unknown as { __refusals?: string[] }).__refusals = refusals
    document.addEventListener('securitypolicyviolation', (event) => {
      refusals.push(`${event.violatedDirective}: ${event.blockedURI}`)
    })
  })
}
const refusals = async (page: import('@playwright/test').Page) =>
  await page.evaluate(() => (window as unknown as { __refusals?: string[] }).__refusals ?? [])

test.describe.configure({ mode: 'serial' })

test('the dev mode breaks no rule of the policy', async ({ app }) => {
  await watch(app)
  await go(app, '/newsroom.articles')
  await expect(app.getByRole('button', { name: 'admin@example.com' })).toBeVisible({
    timeout: 60_000,
  })
  expect(await refusals(app), 'the page broke the policy').toEqual([])
})

test('the dev mode is served with the strict policy, and the WebAssembly alone', async ({
  request,
}) => {
  const policy = (await request.get('/')).headers()['content-security-policy']
  expect(policy, 'the site has no Content-Security-Policy').toBeTruthy()
  // The styles are files: no style is written into the document.
  expect(policy).toContain("style-src 'self'")
  expect(policy).not.toContain('unsafe-inline')
  // The scripts are the site's own: nothing is compiled, and nothing is fetched elsewhere.
  expect(policy).toContain("script-src 'self'")
  expect(policy).not.toContain("'unsafe-eval'")
  // The in-page PostgreSQL is WebAssembly, and only the dev mode may compile it.
  expect(policy).toContain("'wasm-unsafe-eval'")
  expect(policy).toContain("object-src 'none'")
  expect(policy).toContain("frame-ancestors 'none'")
  expect(policy).toContain("base-uri 'none'")
  expect(policy).toContain("form-action 'self'")
  expect(policy).toContain("img-src 'self'")
  expect(policy).not.toContain('data:')
})

test('a reader cannot be sent elsewhere by a link', async ({ browser, baseURL }) => {
  // The address is a hash of this document: a query that names a place to go is not read.
  const context = await browser.newContext()
  const page = await context.newPage()
  const elsewhere: string[] = []
  page.on('framenavigated', (frame) => {
    if (!frame.url().startsWith(baseURL!)) elsewhere.push(frame.url())
  })
  await page.goto(`${baseURL}/?from=https://example.com/evil#/newsroom.articles`)
  await page.waitForTimeout(2000)
  expect(elsewhere, 'the page was sent somewhere else').toEqual([])
  expect(page.url()).toContain(baseURL!)
  await context.close()
})

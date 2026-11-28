import { address, expect, go, rows, test } from './support.ts'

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

import { chromium, expect } from '@playwright/test'

const password = process.env.AUTH_TEST_PASSWORD
const certificates = process.env.PLATFORM_CERTIFICATES
if (!password || !certificates)
  throw new Error('Set AUTH_TEST_PASSWORD and PLATFORM_CERTIFICATES for the Compose check.')

const domain = process.env.PLATFORM_DOMAIN ?? 'localhost'
const port = process.env.EDGE_TLS_PORT ?? '4433'
const role = process.env.PLATFORM_ADMIN ?? 'admin@example.test'
const site = `https://${process.env.PLATFORM_APP_HOST ?? 'app'}.${domain}:${port}`
const issuer = `https://${process.env.PLATFORM_IDP_HOST ?? 'idp'}.${domain}:${port}`
const relay = `wss://${process.env.PLATFORM_API_HOST ?? 'api'}.${domain}:${port}/pg`
const executablePath = process.env.PLATFORM_CHROME

const browser = await chromium.launch({ executablePath })
try {
  const page = await browser.newPage({ ignoreHTTPSErrors: true })
  for (const endpoint of [
    `${site}/config.json`,
    `${issuer}/.well-known/openid-configuration`,
    `${relay.replace(/^wss:/, 'https:').replace(/\/pg$/, '/ready')}`,
  ]) {
    await expect
      .poll(async () => (await page.request.get(endpoint).catch(() => undefined))?.status(), {
        timeout: 15000,
      })
      .toBe(200)
  }
  await page.goto(`${site}/#/data/campaigns/objectives`)
  await page.getByRole('button', { name: 'Sign in with your organization' }).click()
  await page.locator('#login').fill(role)
  await page.locator('#password').fill(password)
  const tokenResponse = page.waitForResponse(
    (response) => response.url() === `${issuer}/token` && response.ok()
  )
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  const { access_token, id_token, refresh_token } = (await (await tokenResponse).json()) as {
    access_token?: string
    id_token?: string
    refresh_token?: string
  }
  const token = [access_token, id_token].find((value) => value?.split('.').length === 3)
  if (!token) throw new Error('The issuer returned no signed token.')
  // The token comes with a refresh token, which renews it without the person being asked.
  if (!refresh_token) throw new Error('The issuer returned no refresh token.')
  await expect(page.getByRole('button', { name: `Signed in as ${role}` })).toBeVisible({
    timeout: 15000,
  })
  await expect(page.getByText('Quillon Furnishings Phoenix spring', { exact: true })).toBeVisible()

  // The page is loaded again: the reader is still signed in, and the issuer is not asked
  // for another sign-in: the sign-in is kept in the browser.
  let asked = 0
  page.on('request', (request) => {
    if (request.url().startsWith(issuer)) asked += 1
  })
  await page.reload()
  await expect(page.getByRole('button', { name: `Signed in as ${role}` })).toBeVisible({
    timeout: 15000,
  })
  expect(asked).toBe(0)

  const result = Bun.spawnSync(['bun', 'test', 'packages/relay/test/live.test.ts'], {
    stdout: 'inherit',
    stderr: 'inherit',
    env: {
      ...process.env,
      PGDATABASE: 'platform',
      TEST_ROLE: role,
      TEST_OTHER_ROLE: 'alice@example.com',
      TEST_TOKEN: token,
      TEST_ORIGIN: site,
      TEST_RELAY_URL: relay,
      TEST_RELAY_CA: `${certificates}/ca.crt`,
    },
  })
  if (result.exitCode !== 0) throw new Error('The live relay test failed.')
} finally {
  await browser.close()
}

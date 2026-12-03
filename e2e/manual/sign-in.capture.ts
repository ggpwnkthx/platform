import type { Page } from '@playwright/test'
import { expect, test } from '../fixtures.ts'
import { chapter } from './shoot.ts'

/**
 * Signing in to the published site, through the platform's issuer (e2e/manual/issuer.ts):
 * the site's own card, the issuer's pages in the site's look, and the pages psql's sign-in
 * leads to. The issuer is real; the site's relay is not running, so nobody gets as far as
 * the rows.
 */
const shot = chapter('sign-in')
const issuer = 'http://idp.localhost:5556'
/** Alice's password, as e2e/manual/issuer.ts gives her one. */
const password = 'platform-manual'

/**
 * The part of the window a sign-in page uses, and a margin around it: the card, and under it
 * the site's note and footer. The rest of the window is empty.
 */
async function around(page: Page) {
  const box = await page.locator('main > *').first().boundingBox()
  if (!box) throw new Error('The sign-in page has nothing in it.')
  const margin = 24
  return {
    x: Math.floor(box.x - margin),
    y: Math.floor(box.y - margin),
    width: Math.ceil(box.width + 2 * margin),
    height: Math.ceil(box.height + 2 * margin),
  }
}

test('signing in to the site', async ({ page }) => {
  await page.goto('/')
  const start = page.getByRole('button', { name: 'Sign in with your organization' })
  await expect(start).toBeVisible()
  await shot(page, '01-site', { clip: await around(page) })

  // More than one way to sign in: the issuer asks which.
  await start.click()
  // The pages are the site's own: the issuer sends the browser there.
  await expect(page).toHaveURL(/\/sign-in\/#i=/)
  await expect(page.getByRole('heading', { name: 'Sign in to Campaigns' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Continue with Example SSO' })).toBeVisible()
  await shot(page, '02-choose', { clip: await around(page) })

  // An account with a password.
  await page.getByRole('link', { name: 'Continue with Email' }).click()
  await page.locator('#login').fill('alice@example.com')
  await expect(page.getByRole('link', { name: 'Use another way to sign in' })).toBeVisible()
  await shot(page, '03-password', { clip: await around(page) })

  // A password that does not match.
  await page.locator('#password').fill('not her password')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('do not match an account')
  await shot(page, '04-wrong-password', { clip: await around(page) })

  // A sign-in left too long, or opened from an old link.
  await page.goto(`${issuer}/auth?req=gone`)
  await expect(page.getByRole('heading', { name: 'The sign-in did not go through' })).toBeVisible()
  await shot(page, '05-expired', { clip: await around(page) })
})

test('signing in psql', async ({ page }) => {
  // What psql asks the issuer for, and prints: an address and a code.
  const answer = await page.request.post(`${issuer}/device/code`, {
    form: { client_id: 'platform-psql', scope: 'openid email' },
  })
  expect(answer.ok()).toBe(true)
  const { verification_uri_complete: address } = (await answer.json()) as {
    verification_uri_complete: string
  }
  await page.goto(address)
  await expect(page.getByRole('heading', { name: 'Connect a terminal' })).toBeVisible()
  // The code is new each time.
  await shot(page, '06-device', { clip: await around(page), mask: [page.getByLabel('Code')] })

  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('link', { name: 'Continue with Email' }).click()
  await page.locator('#login').fill('alice@example.com')
  await page.locator('#password').fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'psql is signed in' })).toBeVisible()
  await shot(page, '07-device-done', { clip: await around(page) })
})

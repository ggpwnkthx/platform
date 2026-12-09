import type { Locator } from '@playwright/test'
import { expect, signIn, test } from './fixtures.ts'

/** The first ground painted over an element, walking up from it. */
const groundOver = (element: Locator) =>
  element.evaluate((el: Element) => {
    for (let node: Element | null = el; node; node = node.parentElement) {
      const ground = getComputedStyle(node).backgroundColor
      if (ground !== 'rgba(0, 0, 0, 0)') return ground
    }
    return 'none'
  })

/** How light a colour the browser computed is: 0 for black, 255 for white. */
const lightness = (computed: string) => {
  const [r = 0, g = 0, b = 0] = computed.match(/[\d.]+/g)!.map(Number)
  // A mixed colour is computed as `color(srgb …)`, whose channels are 0 to 1; `rgb(…)` is 0 to 255.
  const scale = computed.startsWith('color(') ? 255 : 1
  return ((r + g + b) / 3) * scale
}

/**
 * The colour scheme: the page follows the reader's system until they choose, and the
 * choice is remembered, and the page says which ground it is on.
 */
test("the page follows the system, and the reader's choice is remembered", async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/')
  await expect(page.locator('html')).toHaveAttribute('data-mantine-color-scheme', 'dark')
  // The ground the page is drawn on is the dark one.
  const dark = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/')
  await expect(page.locator('html')).toHaveAttribute('data-mantine-color-scheme', 'light')
  const light = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
  expect(dark).not.toBe(light)
})

test('the button in the header turns the page from light to dark, and back', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/')
  await expect(page.locator('html')).toHaveAttribute('data-mantine-color-scheme', 'light')
  await page.getByRole('button', { name: 'Dark mode' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-mantine-color-scheme', 'dark')
  const dark = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
  // The choice is remembered: the page is dark when it is opened again.
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-mantine-color-scheme', 'dark')
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(dark)
  await page.getByRole('button', { name: 'Light mode' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-mantine-color-scheme', 'light')
})

test('the grounds a page paints itself are of the scheme the page is in', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await signIn(page, 'alice@example.com', '/data/campaigns/contracts')
  // A row changed and not yet written, and a group of conditions: the two grounds a rule draws.
  await page.getByRole('gridcell', { name: 'Spring push in Phoenix and Portland.' }).dblclick()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.type('Spring and summer push in Phoenix and Portland.')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('status').filter({ hasText: 'One row is changed' })).toBeVisible()
  await page.getByRole('button', { name: /^Filter/ }).click()
  const label = page.getByRole('button', { name: 'Condition', exact: true })
  await expect(label).toBeVisible()
  const bar = page.getByRole('status').filter({ hasText: 'One row is changed' })
  const grounds = async () => [lightness(await groundOver(bar)), lightness(await groundOver(label))]

  for (const ground of await grounds()) expect(ground).toBeLessThan(128)

  // The same two in the light scheme, on the same page: the tokens are of both, so the
  // grounds follow the scheme and not the page they were drawn in.
  await page.getByRole('button', { name: 'Light mode' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-mantine-color-scheme', 'light')
  // The press outside the filter closed it: it is opened again, on a group as before.
  await page.getByRole('button', { name: /^Filter/ }).click()
  for (const ground of await grounds()) expect(ground).toBeGreaterThan(128)
})

import { accessible, expect, signIn, test } from './fixtures.ts'

/**
 * The reader's settings: a page of their own under their name, whose choices are kept in
 * the database and not in the browser, so that they are found again where the browser
 * has forgotten everything, and are nobody else's.
 */
const settingsOf = async (page: import('@playwright/test').Page, person: string) => {
  await page.getByRole('button', { name: `Signed in as ${person}` }).click()
  await page.getByRole('menuitem', { name: 'Settings' }).click()
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible()
}

test('the settings are a page under the reader’s name, and say whose they are', async ({
  page,
}) => {
  await signIn(page, 'alice@example.com')
  await settingsOf(page, 'alice@example.com')
  await expect(page).toHaveURL(/#\/settings$/)
  await expect(page.getByText(/What you have chosen for yourself, alice@example.com/)).toBeVisible()
  await expect(page.getByRole('radio', { name: 'My system’s' })).toBeChecked()
  await expect(page.getByRole('combobox', { name: 'Start page' })).toHaveValue(
    'The first table you may read'
  )
  await accessible(page)
})

test('the colour scheme is the reader’s where the browser has forgotten it, and nobody else’s', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await signIn(page, 'alice@example.com', '/settings')
  await page.getByRole('radio', { name: 'Dark' }).check()
  await expect(page.locator('html')).toHaveAttribute('data-mantine-color-scheme', 'dark')
  // The header's button says the same choice, and is kept as the page's own is.
  await expect(page.getByRole('button', { name: 'Light mode' })).toBeVisible()
  // The choice is written a moment after it is made.
  await page.waitForTimeout(1000)
  // Bob, in the same browser, with what the browser kept thrown away: his page is the system's.
  await page.evaluate(() => localStorage.clear())
  await signIn(page, 'bob@example.com', '/settings')
  await page.reload()
  await expect(page.getByRole('button', { name: 'Signed in as bob@example.com' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-mantine-color-scheme', 'light')
  await expect(page.getByRole('radio', { name: 'My system’s' })).toBeChecked()
  // And alice finds hers, though this browser no longer holds it.
  await page.evaluate(() => localStorage.clear())
  await signIn(page, 'alice@example.com', '/settings')
  await expect(page.locator('html')).toHaveAttribute('data-mantine-color-scheme', 'dark')
  await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked()
})

test('the start page is where the site’s own address takes the reader, and Data is still the data', async ({
  page,
}) => {
  await signIn(page, 'alice@example.com', '/settings')
  await page.getByRole('combobox', { name: 'Start page' }).click()
  await page.getByRole('option', { name: 'Workflow' }).click()
  await page.goto('/#/')
  await expect(page).toHaveURL(/#\/workflow/)
  await page.getByRole('link', { name: 'Data', exact: true }).click()
  await expect(page).toHaveURL(/#\/data\/[^/]+\/[^/]+/)
  // A table of the reader's choosing.
  await page.goto('/#/settings')
  await page.getByRole('combobox', { name: 'Start page' }).click()
  await page.getByRole('option', { name: 'Objectives', exact: true }).click()
  await page.goto('/#/')
  await expect(page).toHaveURL(/#\/data\/campaigns\/objectives/)
})

test('the time zone picker is not offered until its zones are read', async ({ page }) => {
  await signIn(page, 'alice@example.com', '/data/campaigns/advertisers')
  // The page is slowed, and the settings drawn afresh, so that the zones are still being read
  // when it is drawn: the picker is not offered until they are there, so that nothing typed
  // into it can be lost.
  const slow = await page.context().newCDPSession(page)
  await slow.send('Emulation.setCPUThrottlingRate', { rate: 6 })
  await page.goto('/#/settings')
  const zone = page.getByRole('combobox', { name: 'Time zone' })
  await expect(zone).toBeDisabled()
  await expect(zone).toBeEnabled()
  await zone.click()
  await zone.fill('Asia/Tok')
  await page.getByRole('option', { name: 'Asia/Tokyo' }).click()
  await expect(zone).toHaveValue('Asia/Tokyo')
})

test('PostgreSQL writes a moment in the time zone the reader chose', async ({ page }) => {
  await signIn(page, 'alice@example.com', '/settings')
  const zone = page.getByRole('combobox', { name: 'Time zone' })
  await zone.click()
  await zone.fill('Asia/Tok')
  await page.getByRole('option', { name: 'Asia/Tokyo' }).click()
  await page.goto('/#/sql')
  await page.getByRole('textbox', { name: 'SQL' }).click()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.type("SELECT '2026-01-01 00:00:00+00'::timestamptz AS at")
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  await expect(page.getByRole('grid', { name: 'Rows of statement 1' })).toContainText(
    '2026-01-01 09:00:00+09'
  )
  // The zone is taken back, and the server's own is the session's again.
  await page.goto('/#/settings')
  await expect(page.getByRole('combobox', { name: 'Time zone' })).toHaveValue('Asia/Tokyo')
  await page.getByRole('combobox', { name: 'Time zone' }).click()
  await page.getByRole('option', { name: /^The server’s/ }).click()
  await expect(page.getByRole('combobox', { name: 'Time zone' })).toHaveValue(/^The server’s \(/)
  await page.goto('/#/sql')
  await page.getByRole('textbox', { name: 'SQL' }).click()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.type("SELECT '2026-01-01 00:00:00+00'::timestamptz AS at")
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  await expect(page.getByRole('grid', { name: 'Rows of statement 1' })).not.toContainText('+09')
})

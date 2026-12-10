import { readFile } from 'node:fs/promises'
import { expect, signIn, test } from './fixtures.ts'

/**
 * A long read: the page holds so many rows of it and no more, says that there are more, and
 * sends every row of it to a file a batch at a time. The number of rows a list holds is the
 * reader's own setting.
 */
const ask = async (page: import('@playwright/test').Page, text: string) => {
  await page.getByRole('textbox', { name: 'SQL' }).click()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.type(text)
  await page.getByRole('button', { name: 'Run', exact: true }).click()
}

test('a list of a table says how many rows it has', async ({ page }) => {
  await signIn(page, 'alice@example.com', '/data/campaigns/advertisers')
  await expect(page.getByRole('grid', { name: 'Rows of advertisers' })).toBeVisible()
  await expect(page.getByText('5 rows', { exact: true })).toBeVisible()
})

test('an answer longer than a list holds is its first rows, and every row of it goes to a file', async ({
  page,
}) => {
  // The file is handed over whole here: a browser's own file picker cannot be answered by a test.
  await page.addInitScript(() => {
    delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker
  })
  await signIn(page, 'bob@example.com', '/sql')
  await ask(page, 'SELECT n, n * 2 AS twice FROM generate_series(1, 6000) AS n')
  await expect(page.getByText('The first 5,000 rows', { exact: true })).toBeVisible()
  const longer = page
    .getByRole('status')
    .filter({ hasText: 'The answer is longer than a list holds' })
  await expect(longer).toContainText('nothing it wrote was kept')
  await expect(page.getByRole('grid', { name: 'Rows of statement 1' })).toContainText('twice')
  await expect(page.getByText('5,000 rows', { exact: true })).toBeVisible()

  const download = page.waitForEvent('download')
  await longer.getByRole('button', { name: 'Export every row as CSV' }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe('answer.csv')
  const lines = (await readFile(await file.path(), 'utf8')).split('\r\n')
  expect(lines).toHaveLength(6001)
  expect(lines[0]).toBe('n,twice')
  expect(lines[1]).toBe('1,2')
  expect(lines.at(-1)).toBe('6000,12000')
  await expect(page.getByText('6,000 rows, every one the read answered with.')).toBeVisible()

  // An answer within what a list holds is whole, and nothing is said of it.
  await ask(page, 'SELECT n FROM generate_series(1, 40) AS n')
  await expect(page.getByText('40 rows', { exact: true }).first()).toBeVisible()
  await expect(page.getByText('The answer is longer than a list holds')).toHaveCount(0)
})

test('the rows a list holds are the reader’s setting, and a great many are warned of', async ({
  page,
}) => {
  await signIn(page, 'bob@example.com', '/settings')
  const held = page.getByRole('textbox', { name: 'Rows a list holds' })
  await expect(held).toHaveValue('5,000')
  await expect(page.getByText('This many rows may be more than the browser holds')).toHaveCount(0)
  await held.fill('200000')
  await held.blur()
  await expect(page.getByText('This many rows may be more than the browser holds')).toBeVisible()
  await expect(page.getByRole('alert')).toContainText('the browser may close the tab')
  await held.fill('100')
  await held.blur()
  await expect(page.getByText('This many rows may be more than the browser holds')).toHaveCount(0)
  await page.goto('/#/sql')
  await ask(page, 'SELECT n FROM generate_series(1, 150) AS n')
  await expect(page.getByText('The first 100 rows', { exact: true })).toBeVisible()
  // The choice is kept with the reader, and found again when the page is loaded anew.
  await page.waitForTimeout(1000)
  await page.reload()
  await page.goto('/#/settings')
  await expect(page.getByRole('textbox', { name: 'Rows a list holds' })).toHaveValue('100')
})

import { readFile } from 'node:fs/promises'
import { expect, press, signIn, test } from './fixtures.ts'

/** The dialog a change is shown in: the one that holds the statements, over whatever opened it. */
const review = (page: import('@playwright/test').Page) =>
  page
    .getByRole('dialog')
    .filter({ has: page.getByLabel('Statement') })
    .last()

test('a file of rows shows its first statements, and names the row the database refuses', async ({
  page,
}) => {
  // The file is handed over whole here: a browser's own file picker cannot be answered by a test.
  await page.addInitScript(() => {
    delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker
  })
  await signIn(page, 'alice@example.com', '/data/places/markets')

  // The advertiser's id, as the exported file writes it.
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'CSV' }).click()
  await page.getByRole('menuitem', { name: 'Export the rows in view' }).click()
  const exported = (await readFile(await (await downloading).path(), 'utf8')).split(/\r?\n/)
  const header = exported[0]!.split(',')
  const phoenix = exported
    .find((line) => line.startsWith('Quillon Home Furnishings - Phoenix'))!
    .split(',')
  const advertiser = phoenix[header.indexOf('advertiser_id')]!

  // Six rows for that advertiser, the third of which repeats the first: a market's title
  // is unique to its advertiser, so the database refuses that row and the file with it.
  const titles = ['Tucson', 'Mesa', 'Tucson', 'Reno', 'Boise', 'Spokane']
  const text = [
    'title,advertiser_id',
    ...titles.map((title) => `Quillon Home Furnishings - ${title},${advertiser}`),
  ].join('\n')

  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'CSV' }).click()
  await page.getByRole('menuitem', { name: 'Import rows from a file…' }).click()
  await (await chooser).setFiles({
    name: 'markets-to-add.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(text),
  })
  await expect(page.getByRole('dialog')).toContainText('6 rows are added')
  await page.getByRole('dialog').getByRole('button', { name: 'Add the rows' }).click()

  // Six statements: the first five are shown, and the rest are one button away.
  await review(page).getByRole('button', { name: 'Show the SQL' }).click()
  await expect(review(page).getByLabel('Statement')).toHaveCount(5)
  await review(page).getByRole('button', { name: 'Show all 6 statements' }).click()
  await expect(review(page).getByLabel('Statement')).toHaveCount(6)

  // Nothing is written, and the row of the file that was refused is named.
  await press(page)
  await expect(review(page)).toContainText(
    'The 3 of 6 was refused (row 3 of markets-to-add.csv), and nothing was written.'
  )
  await expect(review(page).getByRole('alert')).toContainText('23505')
  await expect(page.getByRole('grid', { name: 'Rows of markets' })).not.toContainText(
    'Quillon Home Furnishings - Reno'
  )
})

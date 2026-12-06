import { readFile } from 'node:fs/promises'
import { expect, run, signIn } from '../fixtures.ts'
import { chapter, review, test } from './shoot.ts'

const shot = chapter('csv')
/** The list's controls, above its rows. */
const toolbar = { x: 260, y: 56, width: 1140, height: 180 }

test('exporting and importing CSV', async ({ page }) => {
  await signIn(page, 'alice@example.com', '/data/places/markets')
  const grid = page.getByRole('grid', { name: 'Rows of markets' })
  await expect(grid.getByRole('row')).toHaveCount(8)
  await shot(page, '01-csv-buttons', { clip: toolbar })

  // Export: the rows in view, as a file named after the table.
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export CSV' }).click()
  const download = await downloading
  expect(download.suggestedFilename()).toBe('places.markets.csv')
  const exported = (await readFile(await download.path(), 'utf8')).split(/\r?\n/)
  const header = exported[0]!.split(',')
  const phoenix = exported
    .find((line) => line.includes('Quillon Home Furnishings - Phoenix'))!
    .split(',')
  const advertiser = phoenix[header.indexOf('advertiser_id')]!

  // Import a file that names no advertiser: shown, then refused by the row policy.
  const import_ = async (name: string, text: string) => {
    const chooser = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: 'Import CSV' }).click()
    await (await chooser).setFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(text) })
    await expect(review(page)).toContainText('INSERT INTO "places"."markets"')
  }
  await import_('markets-to-add.csv', 'title,region\nQuillon Home Furnishings - Tucson,Southwest\n')
  await shot(page, '02-import-review', { of: review(page) })
  await review(page).getByRole('button', { name: 'Run', exact: true }).click()
  await expect(review(page).getByRole('alert')).toContainText('42501')
  await shot(page, '03-import-refused', { of: review(page) })
  await review(page).getByRole('button', { name: 'Cancel' }).click()

  // The same rows with the advertiser's id, copied from the exported file.
  await import_(
    'markets-to-add.csv',
    `title,advertiser_id\nQuillon Home Furnishings - Tucson,${advertiser}\nQuillon Home Furnishings - Mesa,${advertiser}\n`
  )
  await shot(page, '04-import-with-advertiser', { of: review(page) })
  await run(page, /INSERT INTO "places"\."markets" \("title", "advertiser_id"\)/)
  await expect(grid).toContainText('Quillon Home Furnishings - Mesa')
  await shot(page, '05-imported')
})

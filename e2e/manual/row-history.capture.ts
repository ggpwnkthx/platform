import { expect, run, signIn } from '../fixtures.ts'
import { chapter, review, test } from './shoot.ts'

const shot = chapter('row-history')
/** The column beside a row's form: who made it, what points at it, and its versions. */
const aside = { x: 1000, y: 56, width: 400, height: 844 }

test('row history', async ({ page }) => {
  await signIn(page, 'alice@example.com', '/data/campaigns/objectives')
  await page
    .getByRole('row', { name: /Quillon Furnishings Phoenix spring/ })
    .getByRole('button', { name: /Open row/ })
    .click()
  await expect(page.getByLabel('Impressions owed')).toHaveValue('3000000')
  await expect(page.getByText('version 3', { exact: true })).toBeVisible()
  const startsAt = page.getByLabel('Starts at')
  await shot(page, '01-row-page', { mask: [startsAt] })
  await shot(page, '02-versions', { clip: aside })

  await page.getByRole('button', { name: 'Put back version 1' }).click()
  await expect(page.getByLabel('Impressions owed')).toHaveValue('2000000')
  await shot(page, '03-put-back', { mask: [startsAt] })
  await page.getByRole('button', { name: 'Save this row…' }).click()
  await review(page).getByRole('button', { name: 'Show the SQL' }).click()
  await expect(review(page)).toContainText('UPDATE "campaigns"."objectives"')
  await shot(page, '04-put-back-review', { of: review(page) })
  await run(page, /UPDATE "campaigns"\."objectives" SET .*"impressions_owed"/)
  await expect(page.getByText('version 4', { exact: true })).toBeVisible()
  await page.getByRole('heading', { name: 'Objectives', level: 1 }).scrollIntoViewIfNeeded()
  await shot(page, '05-new-version', { clip: aside })
})

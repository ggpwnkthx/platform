import type { Locator, Page } from '@playwright/test'
import { expect, signIn, test } from '../fixtures.ts'

/**
 * The look: what the pages of the development site are drawn as, in each scheme. A
 * difference from the images kept beside this spec is a change in the look — one that is
 * meant is kept with `bun run look:update`, and one that is not is seen before it ships.
 *
 * What is drawn must not depend on the moment or on the pointer: the pointer rests in a
 * corner, the SQL page runs a statement that returns no time, and what the development
 * site's data holds of the moment it was made — a row's id, its stamps, a date written
 * relative to now — is masked. The rest is the look.
 */
const shot = async (page: Page, name: string, mask: Locator[] = []) => {
  await page.mouse.move(2, 2)
  await expect(page).toHaveScreenshot(`${name}.png`, {
    animations: 'disabled',
    caret: 'hide',
    mask,
    // A masked place is drawn in the ground's own grey, and not in a colour of its own.
    maskColor: name.endsWith('-dark') ? '#343a40' : '#dee2e6',
    // A pixel of anti-aliasing is not a change in the look.
    maxDiffPixelRatio: 0.002,
  })
}

/** The cells of the columns that hold a moment: the data writes them relative to its own. */
const moments = async (page: Page) => {
  const masks: Locator[] = []
  for (const header of await page.getByRole('columnheader').all()) {
    if (!/(^| )(at|on)$/i.test((await header.textContent())?.trim() ?? '')) continue
    const index = await header.getAttribute('aria-colindex')
    if (index) masks.push(page.locator(`.rdg-cell[aria-colindex="${index}"]`))
  }
  return masks
}

for (const scheme of ['light', 'dark'] as const) {
  test(`the pages, in the ${scheme} scheme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme })

    // The sign-in, before anyone is signed in: PostgreSQL in the page has started, and the
    // people are offered. While it starts the page says what it is doing, and that is a
    // moment, not a look.
    await page.goto('/')
    await expect(page.getByRole('button', { name: /admin@example.com/ })).toBeVisible()
    await shot(page, `sign-in-${scheme}`)

    // The rows of a table, with a row changed and not yet written, and a group of conditions.
    await signIn(page, 'admin@example.com', '/data/campaigns/objectives')
    await expect(page.getByRole('grid', { name: 'Rows of objectives' })).toBeVisible()
    await shot(page, `rows-${scheme}`, await moments(page))
    // The first cell that may be written: whichever the table has, the bar under it is the same.
    const writable = await page.evaluate(() =>
      [...document.querySelectorAll('.rdg-cell')].findIndex(
        (cell) => cell.getAttribute('aria-readonly') !== 'true' && (cell.textContent ?? '').trim()
      )
    )
    await page.getByRole('gridcell').nth(writable).dblclick()
    await page.keyboard.press('ControlOrMeta+A')
    await page.keyboard.type('Changed, and not yet written')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('status').filter({ hasText: 'One row is changed' })).toBeVisible()
    await shot(page, `staged-${scheme}`)
    await page.getByRole('button', { name: 'Forget the changes' }).click()
    await page.getByRole('button', { name: /^Filter/ }).click()
    await page.getByRole('button', { name: 'Group of conditions' }).click()
    await expect(page.getByText('Any one condition is enough').first()).toBeVisible()
    await shot(page, `filter-${scheme}`)
    await page.keyboard.press('Escape')

    // One row: its form. What stands beside it — the row's id, its stamps, its versions — is
    // all of the moment the data was made, and is masked; the form's own date is too.
    await page.goto('/#/data/campaigns/objectives')
    await page
      .getByRole('row', { name: /Quillon Furnishings Phoenix spring/ })
      .getByRole('button', { name: /Open row/ })
      .click()
    await expect(page.getByLabel('Impressions owed')).toBeVisible()
    // Both reads beside the form have answered: what stands on the row, and its versions.
    await expect(page.getByText('No row points at it.')).toBeVisible()
    await expect(page.getByText('The row as it was made.')).toBeVisible()
    await shot(page, `row-${scheme}`, [
      page.getByRole('heading', { name: 'What stands on it' }).locator('..'),
      page.getByLabel('Starts at'),
    ])

    // The administration: its overview, a list of a kind, and the drawer over it.
    await page.goto('/#/admin')
    await expect(page.getByText('Operator of the platform')).toBeVisible()
    await shot(page, `admin-${scheme}`)
    await page.goto('/#/admin/roles')
    await expect(page.getByRole('grid', { name: 'Roles' })).toBeVisible()
    await shot(page, `roles-${scheme}`)
    // The roles sort by name and the list is drawn a window at a time: `viewers` is searched
    // for, so that its row is on the page.
    await page.getByRole('textbox', { name: 'Search' }).fill('viewers')
    await page
      .getByRole('grid', { name: 'Roles' })
      .getByRole('row', { name: /viewers/ })
      .getByRole('gridcell', { name: 'group' })
      .click()
    await expect(page.getByRole('dialog', { name: 'viewers' })).toBeVisible()
    await shot(page, `role-drawer-${scheme}`)
    await page.keyboard.press('Escape')

    // A schema's objects, and the diagram of its keys.
    await page.goto('/#/admin/schemas/campaigns')
    await expect(page.getByRole('grid', { name: 'Tables' })).toBeVisible()
    await shot(page, `schema-${scheme}`)
    await page.goto('/#/admin/schemas/campaigns/diagram')
    await expect(page.locator('.diagram-table').first()).toBeVisible()
    await page.waitForTimeout(1500)
    await shot(page, `diagram-${scheme}`)

    // The SQL page, with the answer to a statement that holds no time.
    await page.goto('/#/sql')
    const editor = page.getByRole('textbox', { name: 'SQL' })
    await editor.click()
    await page.keyboard.press('ControlOrMeta+A')
    await page.keyboard.type("SELECT 'a' AS letter, 2 AS number, NULL AS nothing;")
    await page.getByRole('button', { name: 'Run', exact: true }).click()
    await expect(page.getByRole('grid').first()).toBeVisible()
    await shot(page, `sql-${scheme}`)
  })
}

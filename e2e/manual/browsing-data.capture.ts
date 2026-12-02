import { expect, run, signIn } from '../fixtures.ts'
import { chapter, review, test } from './shoot.ts'

const shot = chapter('browsing-data')

test('browsing data', async ({ page }) => {
  await signIn(page, 'alice@example.com', '/data/campaigns_audiences/audiences')
  const grid = page.getByRole('grid', { name: 'Rows of audiences' })
  await expect(grid.getByRole('row')).toHaveCount(7)
  await shot(page, '01-grid-overview')

  // Search: every column that can be searched, as you type.
  const search = page.getByRole('textbox', { name: 'Search' })
  await search.fill('Mor')
  await expect(grid.getByRole('row')).toHaveCount(3)
  await shot(page, '02-search')
  await search.fill('')
  await expect(grid.getByRole('row')).toHaveCount(7)

  // A filter: one group, one condition. Picking a column from its list with the mouse closes
  // the panel, so the condition is put in the address, and the panel opened on it.
  await page.getByRole('button', { name: 'Filter' }).click()
  await page.getByRole('button', { name: 'Group of conditions' }).click()
  await expect(page.getByRole('dialog').getByRole('combobox', { name: 'Column' })).toBeVisible()
  await shot(page, '03-filter-new-group', { of: page.getByRole('dialog') })
  await page.keyboard.press('Escape')
  const weeks = {
    groups: [{ any: false, conditions: [{ column: 'ttl_unit', op: 'eq', value: 'weeks' }] }],
  }
  await page.goto(
    `/#/data/campaigns_audiences/audiences?filter=${encodeURIComponent(JSON.stringify(weeks))}`
  )
  await expect(grid.getByRole('row')).toHaveCount(2)
  await page.getByRole('button', { name: 'Filter (1)' }).click()
  const filter = page.getByRole('dialog')
  const value = filter.getByRole('textbox', { name: 'Value' })
  await expect(value).toHaveValue('weeks')
  // The panel opens with the switch focused; the value is what this picture is about.
  await value.focus()
  await shot(page, '04-filter-menu', { of: filter })
  await page.keyboard.press('Escape')
  await expect(filter).toHaveCount(0)
  // Escape gives the focus back to the button: its ring is not the highlight shown.
  await page.getByRole('button', { name: 'Filter (1)' }).blur()
  await shot(page, '05-filtered')
  await page.getByRole('button', { name: 'Filter (1)' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Clear' }).click()
  await page.keyboard.press('Escape')
  await expect(grid.getByRole('row')).toHaveCount(7)

  // Sort by a column: its heading.
  await grid.getByRole('columnheader', { name: 'Name' }).click()
  await expect(page).toHaveURL(/sort=/)
  await expect(grid.getByRole('row').nth(1)).toContainText('Bell Road')
  await shot(page, '06-sorted')

  // The columns: shown, hidden and pinned.
  await page.getByRole('button', { name: /^Columns/ }).click()
  await expect(page.getByRole('menu')).toBeVisible()
  await shot(page, '07-columns-menu', { of: page.getByRole('menu') })
  await page.keyboard.press('Escape')

  // Group the rows by a column, and open one group.
  await page.getByRole('combobox', { name: 'Group by' }).click()
  await page.getByRole('option', { name: 'Unit', exact: true }).click()
  await page.getByRole('button', { name: /^days/ }).click()
  await expect(
    page.getByRole('grid', { name: 'Rows of audiences' }).getByRole('row').nth(1)
  ).toBeVisible()
  await shot(page, '08-grouped')

  // The gallery: a card for each row.
  await page.getByText('Gallery', { exact: true }).click()
  await expect(
    page.getByRole('button', { name: /Open Mor Furniture store visitors/ })
  ).toBeVisible()
  await shot(page, '09-gallery')

  // The kanban: a stack for each value of the column the rows are grouped by.
  await page.getByText('Kanban', { exact: true }).click()
  await expect(page.getByText('days', { exact: true })).toBeVisible()
  // Each stack reads its own cards: all six are in when every stack is.
  await expect(page.getByRole('button', { name: /^Open / })).toHaveCount(6)
  await shot(page, '10-kanban')

  // Save the arrangement as a layout.
  await page.getByText('Grid', { exact: true }).click()
  await page.getByRole('combobox', { name: 'Group by' }).click()
  await page.getByRole('option', { name: 'Unit', exact: true }).click()
  await expect(page.getByRole('combobox', { name: 'Group by' })).toHaveValue('')
  await page.getByRole('button', { name: 'Save layout' }).click()
  await page.getByLabel('Layout name').fill('Audiences by name')
  await shot(page, '11-save-layout', { of: page.getByRole('dialog') })
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(review(page)).toHaveAccessibleName('Save layout Audiences by name')
  await shot(page, '12-save-layout-review', { of: review(page) })
  await run(page, /INSERT INTO platform\.layouts/)
  await expect(page.getByRole('button', { name: 'Layouts (1)' })).toBeVisible()
  await page.getByRole('button', { name: 'Layouts (1)' }).click()
  await expect(page.getByRole('menuitem', { name: /Audiences by name/ })).toBeVisible()
  await shot(page, '13-layouts-menu', { of: page.getByRole('menu') })
})

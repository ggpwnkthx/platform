import { expect, run, signIn } from '../fixtures.ts'
import { chapter, review, settle, test } from './shoot.ts'

const shot = chapter('changing-tables')

test('a column', async ({ page }) => {
  await signIn(page, 'admin@example.com', '/admin/schemas/campaigns_places?table=markets')
  const drawer = page.getByRole('dialog', { name: 'Markets' })
  await expect(drawer.getByRole('grid', { name: 'Columns' })).toContainText('advertiser_id')
  await shot(page, '01-table-drawer')

  await drawer.getByRole('button', { name: 'Add column' }).click()
  const form = page.getByRole('dialog', { name: 'Add column' })
  await form.getByLabel('Name').first().fill('region')
  await form.getByLabel('Shown as').fill('Region')
  await shot(page, '02-add-column', { of: form, height: 760 })
  await form.getByRole('button', { name: 'Review statements' }).click()
  await expect(review(page)).toContainText('ADD COLUMN "region" text')
  await shot(page, '03-add-column-review', { of: review(page) })
  await run(page, /ALTER TABLE "campaigns_places"\."markets" ADD COLUMN "region" text/)
  await expect(drawer.getByRole('grid', { name: 'Columns' })).toContainText('region')
  await shot(page, '04-column-added')
})

test('privileges', async ({ page }) => {
  await signIn(
    page,
    'admin@example.com',
    '/admin/schemas/campaigns?table=objectives&part=privileges'
  )
  const drawer = page.getByRole('dialog', { name: 'Objectives' })
  const grants = drawer.getByRole('grid', { name: 'Privileges' })
  await expect(grants).toContainText('campaigns_viewers')
  await shot(page, '05-privileges')

  await grants.getByRole('button', { name: 'Change privilege campaigns_viewers' }).click()
  const form = page.getByRole('dialog', { name: 'Change privilege campaigns_viewers' })
  await expect(form.getByText('SELECT: the columns')).toBeVisible()
  await shot(page, '06-change-privilege', { of: form, height: 900 })
  // Let viewers read the budget as well: one column more.
  const columns = form
    .getByRole('textbox', { name: 'SELECT: the columns' })
    .or(form.getByRole('combobox', { name: 'SELECT: the columns' }))
  await columns.click()
  await page.getByRole('option', { name: 'budget', exact: true }).click()
  await page.keyboard.press('Escape')
  await form.getByRole('button', { name: 'Review statements' }).click()
  await expect(review(page)).toContainText('GRANT SELECT ("budget")')
  await shot(page, '07-privilege-review', { of: review(page) })
  await run(page, /GRANT SELECT \("budget"\)/)
})

test('row security and policies', async ({ page }) => {
  await signIn(page, 'admin@example.com', '/admin/schemas/campaigns?table=objectives&part=policies')
  const drawer = page.getByRole('dialog', { name: 'Objectives' })
  await expect(drawer.getByRole('switch', { name: 'Row security on' })).toBeChecked()
  await expect(drawer.getByRole('grid', { name: 'Row policies' })).toContainText('inherited')
  await shot(page, '08-row-security')

  await drawer.getByRole('button', { name: 'Add policy' }).click()
  const form = page.getByRole('dialog', { name: 'Add policy' })
  await form.getByLabel('Name').fill('viewers_current')
  await form.getByRole('combobox', { name: 'Command' }).click()
  await page.getByRole('option', { name: 'SELECT', exact: true }).click()
  await form
    .getByLabel('USING: which rows it shows, in SQL')
    .fill("starts_at > now() - interval '1 year'")
  await shot(page, '09-add-policy', { of: form, height: 700 })
  await form.getByRole('button', { name: 'Review statements' }).click()
  await expect(review(page)).toContainText('CREATE POLICY')
  await shot(page, '10-policy-review', { of: review(page) })
})

test('a member and a person', async ({ page }) => {
  await signIn(page, 'admin@example.com', '/admin/roles?role=tenant_northwind_west')
  const drawer = page.getByRole('dialog', { name: 'tenant_northwind_west' })
  await drawer.getByRole('tab', { name: 'Members' }).click()
  await drawer.getByRole('button', { name: 'Add member' }).click()
  const form = page.getByRole('dialog', { name: 'Add member' })
  await form.getByRole('combobox', { name: 'Member' }).click()
  await page.getByRole('option', { name: 'bob@example.com', exact: true }).click()
  await shot(page, '11-add-member', { of: form, height: 300 })
  await form.getByRole('button', { name: 'Review statements' }).click()
  await expect(review(page)).toContainText('GRANT')
  await shot(page, '12-add-member-review', { of: review(page) })
  await run(page, /GRANT "tenant_northwind_west" TO "bob@example\.com"/)
  await expect(drawer.getByRole('grid', { name: 'Members' })).toContainText('bob@example.com')
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: 'Add role' }).click()
  const person = page.getByRole('dialog', { name: 'Add role' })
  // The dialog places the focus once it has come in: wait for that, so the name is typed
  // into a box that keeps it, and the picture shows it focused every time.
  await settle(page)
  await person.getByLabel('Name').fill('dana@example.com')
  await expect(person.getByLabel('Name')).toBeFocused()
  await shot(page, '13-add-role', { of: person, height: 300 })
  await person.getByRole('button', { name: 'Review statements' }).click()
  await expect(review(page)).toContainText('CREATE ROLE')
  await shot(page, '14-add-role-review', { of: review(page) })
})

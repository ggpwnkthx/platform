import { expect, signIn } from '../fixtures.ts'
import { chapter, test } from './shoot.ts'

const shot = chapter('administration')

test('the overview, as the administrator and as a planner', async ({ page }) => {
  await signIn(page, 'admin@example.com', '/admin')
  await expect(page.getByText('Operator of the platform')).toBeVisible()
  await shot(page, '01-overview-admin')
  await signIn(page, 'alice@example.com', '/admin')
  await expect(page.getByText('1 people who sign in, 3 groups.')).toBeVisible()
  await shot(page, '02-overview-alice')
})

test('roles', async ({ page }) => {
  await signIn(page, 'admin@example.com', '/admin/roles')
  const roles = page.getByRole('grid', { name: 'Roles' })
  // Every schema has a group of its own, so the row is named as the one role `admins`.
  await expect(roles.getByRole('row', { name: /^Change role admins\b/ })).toBeVisible()
  await shot(page, '03-roles')

  // The roles sort by name and the list is drawn a window at a time: `viewers` is searched
  // for, so that its row is on the page.
  await page.getByRole('textbox', { name: 'Search' }).fill('viewers')
  await roles
    .getByRole('row', { name: /viewers/ })
    .getByRole('gridcell', { name: 'group' })
    .click()
  const drawer = page.getByRole('dialog', { name: 'viewers' })
  await expect(drawer.getByRole('grid', { name: 'What this role holds' })).toContainText(
    'objectives'
  )
  await shot(page, '04-role-holds')
  await drawer.getByRole('tab', { name: 'Members' }).click()
  await expect(drawer.getByRole('grid', { name: 'Members' })).toContainText('carol@example.com')
  await shot(page, '05-role-members', { of: drawer, height: 440 })
  await drawer.getByRole('tab', { name: 'Default grants' }).click()
  await expect(drawer.getByText('Default grants', { exact: true }).last()).toBeVisible()
  await shot(page, '06-role-default-grants', { of: drawer, height: 440 })
  await page.keyboard.press('Escape')
  await expect(drawer).toHaveCount(0)

  // A planner sees only the roles that are hers.
  await signIn(page, 'alice@example.com', '/admin/roles')
  await expect(roles.getByRole('row', { name: /tenant_northwind/ })).toBeVisible()
  await shot(page, '07-roles-alice')
})

test('schemas, the diagram, storage and extensions', async ({ page }) => {
  const pane = page.getByRole('navigation', { name: 'Pane' })
  await signIn(page, 'admin@example.com', '/admin/schemas/campaigns')
  const tables = page.getByRole('grid', { name: 'Tables' })
  await expect(tables).toContainText('objectives')
  await shot(page, '08-schema')
  // What the schema holds is listed under it in the pane, each with what it holds of it.
  await pane.getByRole('link', { name: /^Routines/ }).click()
  await expect(page.getByRole('grid', { name: 'Routines' })).toContainText('give_access')
  await shot(page, '09-schema-routines')
  await pane.getByRole('link', { name: /^Privileges/ }).click()
  await expect(page.getByRole('grid', { name: 'Privileges on the schema' })).toContainText(
    'viewers'
  )
  await shot(page, '10-schema-privileges')

  await pane.getByRole('link', { name: 'Diagram' }).click()
  await expect(page.locator('.diagram-card')).toHaveCount(12)
  await expect(page.locator('.react-flow__edge').first()).toBeAttached()
  await shot(page, '11-diagram')

  // A card with many columns is folded to the ones that matter; a click opens it.
  const objectives = page.locator('.diagram-card').filter({
    has: page.locator('.diagram-table-title', { hasText: /^Objectives$/ }),
  })
  await objectives.click()
  await expect(objectives.getByText('fewer columns')).toBeVisible()
  await shot(page, '12-diagram-columns')

  await pane.getByRole('link', { name: 'Storage' }).click()
  const sizes = page.getByRole('grid', { name: 'Tables by size' })
  await expect(sizes).toContainText('places.geoframes')
  await shot(page, '13-storage')
  await sizes.getByRole('button', { name: 'Change table campaigns.objectives' }).click()
  const upkeep = page.getByRole('dialog', { name: 'Change table campaigns.objectives' })
  await expect(upkeep.getByRole('button', { name: 'Review statements' })).toBeVisible()
  await shot(page, '14-storage-upkeep', { of: upkeep, height: 200 })
  await upkeep.getByRole('button', { name: 'Cancel' }).click()

  await pane.getByRole('link', { name: 'Extensions' }).click()
  await expect(page.getByRole('grid', { name: 'Extensions' })).toContainText('postgis')
  await shot(page, '15-extensions')
})

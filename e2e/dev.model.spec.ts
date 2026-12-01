import { accessible, expect, run, signIn, test } from './fixtures.ts'

test('a table’s model: a column is added as an ALTER TABLE the owner runs', async ({ page }) => {
  await signIn(page, 'admin@example.com', '/schemas/campaigns/tables/markets')
  await expect(page.getByRole('table', { name: 'Columns' })).toContainText('advertiser_id')
  await page.getByRole('button', { name: 'Add column' }).click()
  await page.getByLabel('Name').first().fill('region')
  await page.getByRole('button', { name: 'Review statements' }).click()
  await run(page, /ALTER TABLE "campaigns"\."markets" ADD COLUMN "region" text/)
  await expect(page.getByRole('table', { name: 'Columns' })).toContainText('region')
  await accessible(page)
})

test('row security and its policies are on the table’s page', async ({ page }) => {
  await signIn(page, 'admin@example.com', '/schemas/campaigns/tables/objectives?tab=policies')
  await expect(page.getByRole('switch', { name: 'Row security on' })).toBeChecked()
  await expect(page.getByRole('table', { name: 'Row policies' })).toContainText('inherited')
})

test('a role’s page says what it holds, as PostgreSQL answers for it', async ({ page }) => {
  await signIn(page, 'admin@example.com', '/roles/campaigns_viewers')
  await expect(page.getByRole('table', { name: 'What this role holds' })).toContainText(
    'objectives'
  )
})

test('the SQL page runs a script as one transaction and shows each answer', async ({ page }) => {
  await signIn(page, 'bob@example.com', '/sql')
  const editor = page.getByRole('textbox', { name: 'SQL' })
  await editor.click()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.type(
    'SELECT title FROM campaigns.advertisers; SELECT count(*) FROM campaigns.tenants'
  )
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  await expect(page.getByRole('table', { name: 'Rows of statement 1' })).toContainText(
    'Oklahoma Mattress Ventures'
  )
  await expect(page.getByRole('table', { name: 'Rows of statement 2' })).toContainText('1')
  await editor.click()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.type('SELECT cpm FROM campaigns.objectives')
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await signIn(page, 'carol@example.com', '/sql')
  await page.getByRole('textbox', { name: 'SQL' }).click()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.type('SELECT cpm FROM campaigns.objectives')
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('42501')
})

test('the schema diagram draws every table and the keys between them', async ({ page }) => {
  await signIn(page, 'admin@example.com', '/schemas/campaigns/diagram')
  await expect(page.locator('.react-flow__node')).toHaveCount(22)
  await expect(page.locator('.react-flow__edge').first()).toBeAttached()
})

test('the command palette finds a table and goes to it', async ({ page }) => {
  await signIn(page, 'alice@example.com', '/sql')
  await page.keyboard.press('ControlOrMeta+K')
  await page.getByRole('textbox', { name: 'Find' }).fill('Markets')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('grid', { name: 'Rows of markets' })).toBeVisible()
})

test('the database, the versions and the schema pages are drawn', async ({ page }) => {
  await signIn(page, 'admin@example.com', '/database')
  await expect(page.getByRole('table', { name: 'Sessions' })).toBeVisible()
  await page.goto('/#/versions/campaigns')
  await expect(page.getByRole('heading', { name: 'Versions' })).toBeVisible()
  await expect(
    page.getByRole('link', { name: 'Mor Furniture Phoenix spring' }).first()
  ).toBeVisible()
  await page.goto('/#/schemas/campaigns?tab=routines')
  await expect(page.getByRole('table', { name: 'Routines' })).toContainText('price_objective')
  await accessible(page)
})

import { accessible, expect, run, signIn, test } from './fixtures.ts'

test('a table’s model: a column is added as an ALTER TABLE the owner runs', async ({ page }) => {
  await signIn(page, 'admin@example.com', '/admin/schemas/places?table=markets')
  await expect(page.getByRole('grid', { name: 'Columns' })).toContainText('advertiser_id')
  await page.getByRole('button', { name: 'Add column' }).click()
  await page.getByLabel('Name').first().fill('region')
  await page.getByRole('button', { name: 'Review statements' }).click()
  await run(page, /ALTER TABLE "places"\."markets" ADD COLUMN "region" text/)
  await expect(page.getByRole('grid', { name: 'Columns' })).toContainText('region')
  await accessible(page)
})

test('row security and its policies are on the table’s page', async ({ page }) => {
  await signIn(page, 'admin@example.com', '/admin/schemas/campaigns?table=objectives&part=policies')
  await expect(page.getByRole('switch', { name: 'Row security on' })).toBeChecked()
  await expect(page.getByRole('grid', { name: 'Row policies' })).toContainText('inherited')
})

test('a role’s page says what it holds, as PostgreSQL answers for it', async ({ page }) => {
  await signIn(page, 'admin@example.com', '/admin/roles?role=viewers')
  await expect(page.getByRole('grid', { name: 'What this role holds' })).toContainText('objectives')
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
  await expect(page.getByRole('grid', { name: 'Rows of statement 1' })).toContainText(
    'Red Mesa Mattress Ventures'
  )
  await expect(page.getByRole('grid', { name: 'Rows of statement 2' })).toContainText('1')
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

test('the schema diagram draws every table and the keys between them, across the schemas', async ({
  page,
}) => {
  await signIn(page, 'admin@example.com', '/admin/schemas/campaigns/diagram')
  // The core's own tables, and the tables of the other schemas that reach it.
  await expect(page.locator('.diagram-card')).toHaveCount(12)
  await expect(page.locator('.diagram-card', { hasText: 'audiences.audiences' })).toBeVisible()
  await expect(page.locator('.react-flow__edge').first()).toBeAttached()

  // A key leaves by the column that holds it: the arrow is drawn from that row of the card.
  await expect(page.locator('[data-id="objectives"] .react-flow__handle.source')).toHaveCount(2)
  await expect(page.locator('[data-id="contracts"] .react-flow__handle.target')).toHaveCount(1)

  // And the other way about: the audiences schema reaches into the core.
  await signIn(page, 'admin@example.com', '/admin/schemas/audiences/diagram')
  await expect(page.locator('.diagram-card', { hasText: 'campaigns.advertisers' })).toBeVisible()
})

test('the diagram is not taken apart and made again when the pointer is over a card', async ({
  page,
}) => {
  await signIn(page, 'admin@example.com', '/admin/schemas/campaigns/diagram')
  await expect(page.locator('.diagram-card')).toHaveCount(12)
  // A card under the pointer keeps the tables a key joins it to in sight. The drawing is
  // not rebuilt for that: the keys are taken from the drawing while it is, and they blink
  // out and back as it is put together again.
  const drawn = page.evaluate(async () => {
    const seen: number[] = []
    for (let at = 0; at < 90; at++) {
      seen.push(document.querySelectorAll('.react-flow__edge').length)
      await new Promise((done) => requestAnimationFrame(() => done(null)))
    }
    return seen
  })
  await page.locator('[data-id="objectives"]').hover()
  await page.waitForTimeout(500)
  await page.mouse.move(1200, 300)
  const seen = await drawn
  expect(Math.min(...seen)).toBe(14)
})

test('the command palette finds a table and goes to it', async ({ page }) => {
  await signIn(page, 'alice@example.com', '/sql')
  await page.keyboard.press('ControlOrMeta+K')
  await page.getByRole('textbox', { name: 'Find' }).fill('Markets')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('grid', { name: 'Rows of markets' })).toBeVisible()
})

test('SQL and the administration are in the menu of the person signed in', async ({ page }) => {
  await signIn(page, 'alice@example.com', '/data/campaigns/advertisers')
  const account = page.getByRole('button', { name: 'Signed in as alice@example.com' })
  await account.click()
  await page.getByRole('menuitem', { name: 'SQL' }).click()
  await expect(page.getByRole('textbox', { name: 'SQL' })).toBeVisible()
  await account.click()
  await page.getByRole('menuitem', { name: 'Admin' }).click()
  await expect(page.getByRole('heading', { name: 'Admin', level: 1 })).toBeVisible()
  // The menu says which of them is the page under it.
  await account.click()
  await expect(page.getByRole('menuitem', { name: 'Admin' })).toHaveAttribute(
    'aria-current',
    'page'
  )
  await page.keyboard.press('Escape')
})

test('the administration and its sections are drawn', async ({ page }) => {
  await signIn(page, 'admin@example.com', '/admin')
  await expect(page.getByRole('heading', { name: 'Admin', level: 1 })).toBeVisible()
  const pane = page.getByRole('navigation', { name: 'Pane' })
  await pane.getByRole('link', { name: 'Sessions' }).click()
  await expect(page.getByRole('grid', { name: 'Sessions' })).toBeVisible()
  await pane.getByRole('link', { name: 'Roles' }).click()
  // The lists of the administration have the controls of the rows of a table.
  const roles = page.getByRole('grid', { name: 'Roles' })
  await page.getByRole('textbox', { name: 'Search' }).fill('viewers')
  await expect(roles.getByRole('row', { name: /viewers/ })).toBeVisible()
  await expect(roles.getByRole('row', { name: /alice@example.com/ })).toHaveCount(0)
  await page.getByRole('textbox', { name: 'Search' }).fill('')
  await expect(roles.getByRole('row', { name: /alice@example.com/ })).toBeVisible()
  await page.getByRole('combobox', { name: 'Group by' }).click()
  await page.getByRole('option', { name: 'Kind' }).click()
  await expect(page.getByRole('button', { name: /^person/ })).toBeVisible()
  await page.getByRole('combobox', { name: 'Group by' }).click()
  await page.getByRole('option', { name: 'Kind' }).click()
  await expect(roles).toBeVisible()
  // The roles sort by name and the list is drawn a window at a time: `viewers` is searched
  // for, so that its row is on the page.
  await page.getByRole('textbox', { name: 'Search' }).fill('viewers')
  const viewers = page.getByRole('grid', { name: 'Roles' }).getByRole('row', { name: /viewers/ })
  await viewers.getByRole('gridcell', { name: 'group' }).click()
  const drawer = page.getByRole('dialog', { name: 'viewers' })
  await expect(drawer.getByRole('grid', { name: 'What this role holds' })).toBeVisible()
  await drawer.getByRole('tab', { name: 'Members' }).click()
  await expect(drawer.getByRole('grid', { name: 'Members' })).toBeVisible()
  await expect(page).toHaveURL(/role=viewers/)
  // A change shown inside it closes on its own, and the role stays open.
  await drawer.getByRole('button', { name: 'Remove member carol@example.com' }).click()
  const shown = page.getByRole('dialog', { name: 'Remove member carol@example.com' })
  await expect(shown).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(shown).toHaveCount(0)
  await expect(drawer).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(drawer).toHaveCount(0)
  await expect(page.getByRole('grid', { name: 'Roles' })).toBeVisible()
  await page.getByRole('link', { name: 'viewers' }).click()
  await expect(drawer).toBeVisible()
  await page.goBack()
  await expect(drawer).toHaveCount(0)
  await expect(page.getByRole('grid', { name: 'Roles' })).toBeVisible()
  // The model is a section of it too: a table opens over its schema. The operation is
  // four schemas, and each is administered on its own.
  await pane.getByRole('link', { name: 'Campaigns', exact: true }).click()
  await expect(page.getByRole('grid', { name: 'Tables' })).toContainText('objectives')
  // What the schema holds is listed under it in the pane, and the part is in the address.
  await pane.getByRole('link', { name: /^Routines/ }).click()
  await expect(page).toHaveURL(/tab=routines/)
  await expect(page.getByRole('grid', { name: 'Routines' })).toContainText('price_objective')
  await pane.getByRole('link', { name: 'Places', exact: true }).click()
  await page.getByRole('grid', { name: 'Tables' }).getByRole('link', { name: 'markets' }).click()
  await expect(
    page.getByRole('dialog', { name: 'Markets' }).getByRole('grid', { name: 'Columns' })
  ).toBeVisible()
  // The addresses from before the administration still lead to the same places.
  await page.goto('/#/roles')
  await expect(page).toHaveURL(/#\/admin\/roles$/)
  await page.goto('/#/database?tab=tables')
  await expect(page).toHaveURL(/#\/admin\/storage$/)
  await page.goto('/#/schemas/campaigns/tables/objectives?tab=policies')
  await expect(page.getByRole('switch', { name: 'Row security on' })).toBeVisible()
  await page.goto('/#/schemas/campaigns?tab=routines')
  await expect(page.getByRole('grid', { name: 'Routines' })).toContainText('price_objective')
  await accessible(page)
})

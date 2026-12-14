import { accessible, expect, press, rowsRead, run, signIn, test } from './fixtures.ts'

test('the people PostgreSQL would let sign in are offered, and alice sees her tenants’ rows', async ({
  page,
}) => {
  await signIn(page, 'alice@example.com', '/data/campaigns/advertisers')
  const grid = page.getByRole('grid', { name: 'Rows of advertisers' })
  await expect(rowsRead(grid)).toHaveCount(5) // five advertisers
  await expect(grid).toContainText('Quillon Home Furnishings')
  await expect(grid).not.toContainText('Red Mesa Mattress Ventures')
  await accessible(page)
})

test('a cell is edited, staged, shown as an UPDATE under its version, and written', async ({
  page,
}) => {
  await signIn(page, 'alice@example.com', '/data/campaigns/contracts')
  const cell = page.getByRole('gridcell', { name: 'Spring push in Phoenix and Portland.' })
  await cell.dblclick()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.type('Spring and summer push in Phoenix and Portland.')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('status').filter({ hasText: 'One row is changed' })).toBeVisible()
  await page.getByRole('button', { name: 'Save changes…' }).click()
  await run(
    page,
    /UPDATE "campaigns"\."contracts" SET "notes" = \$1 WHERE "id" = \$2 AND "version" = \$3/
  )
  await expect(
    page.getByRole('gridcell', { name: 'Spring and summer push in Phoenix and Portland.' })
  ).toBeVisible()
})

test('a viewer is not shown the commercial terms', async ({ page }) => {
  await signIn(page, 'carol@example.com', '/data/campaigns/objectives')
  const grid = page.getByRole('grid', { name: 'Rows of objectives' })
  await expect(grid).toContainText('Hollis holiday appliance run')
  await expect(grid.getByRole('columnheader', { name: 'CPM' })).toHaveCount(0)
})

test('a contract is made with its tenant in one statement; one without is refused at commit', async ({
  page,
}) => {
  await signIn(page, 'alice@example.com', '/data/campaigns/contracts/new')
  await page.getByLabel('Label').fill('NW-2026-099 Winter')
  await page.getByRole('combobox', { name: 'Tenants' }).click()
  await page.getByRole('option', { name: 'Northwind', exact: true }).click()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Make this row…' }).click()
  await run(page, /WITH new_row AS \(INSERT INTO "campaigns"\."contracts"/)
  await expect(page.getByRole('grid', { name: 'Rows of contracts' })).toContainText(
    'NW-2026-099 Winter'
  )

  await page.goto('/#/data/campaigns/contracts/new')
  await page.getByLabel('Label').fill('Orphan')
  await page.getByRole('button', { name: 'Make this row…' }).click()
  await press(page)
  const refusal = page.getByRole('dialog').getByRole('alert')
  await expect(refusal).toContainText('A contract needs at least one tenant')
  await expect(refusal).toContainText('23514')
})

test('a row shows its versions, and an old one is put back through the same statement', async ({
  page,
}) => {
  await signIn(page, 'alice@example.com', '/data/campaigns/objectives')
  await page
    .getByRole('row', { name: /Quillon Furnishings Phoenix spring/ })
    .getByRole('button', { name: /Open row/ })
    .click()
  await expect(page.getByLabel('Impressions owed')).toHaveValue('3000000')
  await expect(page.getByText('version 3', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Put back version 1' }).click()
  await expect(page.getByLabel('Impressions owed')).toHaveValue('2000000')
  await page.getByRole('button', { name: 'Save this row…' }).click()
  await run(page, /UPDATE "campaigns"\."objectives" SET .*"impressions_owed"/)
  await expect(page.getByText('version 4', { exact: true })).toBeVisible()
  await expect(page.getByText('version 3', { exact: true })).toBeVisible()
  await accessible(page)
})

test('a row opens with its form and what stands on it, and is saved', async ({ page }) => {
  await signIn(page, 'alice@example.com', '/data/campaigns/objectives')
  await page
    .getByRole('row', { name: /Quillon Furnishings Portland trail/ })
    .getByRole('button', { name: /Open row/ })
    .click()
  await expect(page.getByLabel('Name')).toHaveValue('Quillon Furnishings Portland trail')
  await expect(page.getByText('What stands on it')).toBeVisible()
  await page.getByLabel('Name').fill('Quillon Furnishings Portland trail, spring')
  await page.getByRole('button', { name: 'Save this row…' }).click()
  await run(page, /UPDATE "campaigns"\."objectives" SET "name" = \$1/)
  await expect(page.getByText('Quillon Furnishings Portland trail, spring').first()).toBeVisible()
  await accessible(page)
})

test('a filter, a search and a grouping are said in the address and read by PostgreSQL', async ({
  page,
}) => {
  const filter = encodeURIComponent(
    JSON.stringify({
      groups: [{ any: false, conditions: [{ column: 'ttl_unit', op: 'eq', value: 'months' }] }],
    })
  )
  await signIn(page, 'bob@example.com', '/data/audiences/audiences')
  await page.goto(`/#/data/audiences/audiences?filter=${filter}`)
  await expect(rowsRead(page.getByRole('grid', { name: 'Rows of audiences' }))).toHaveCount(2)
  await page.goto('/#/data/audiences/audiences?group=%22ttl_unit%22')
  await expect(page.getByRole('button', { name: /weeks/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /months/ })).toContainText('2')
})

test('a filter stays open while its condition is made', async ({ page }) => {
  await signIn(page, 'alice@example.com', '/data/campaigns/advertisers')
  await page.getByRole('button', { name: /^Filter/ }).click()
  // Choosing a column is a choice made inside the filter: the filter is not dismissed by it,
  // and the condition is made without opening it again.
  await page.getByRole('combobox', { name: 'Column' }).click()
  await page.getByRole('option', { name: 'Title', exact: true }).click()
  await expect(page.getByRole('dialog', { name: /^Filter/ })).toBeVisible()
  await page.getByLabel('Value').fill('Quillon Home Furnishings')
  await expect(rowsRead(page.getByRole('grid', { name: 'Rows of advertisers' }))).toHaveCount(1) // the one advertiser
  // And a click outside still closes it.
  await page.getByRole('textbox', { name: 'Search' }).click()
  await expect(page.getByRole('dialog', { name: /^Filter/ })).toBeHidden()
})

test('a condition narrows nothing until it holds a value', async ({ page }) => {
  await signIn(page, 'alice@example.com', '/data/audiences/audiences')
  const grid = page.getByRole('grid', { name: 'Rows of audiences' })
  await expect(rowsRead(grid)).toHaveCount(6)
  // The panel opens on a condition ready to be made: it is not in the address, and no row goes.
  await page.getByRole('button', { name: /^Filter/ }).click()
  await expect(page.getByRole('combobox', { name: 'Column' })).toBeVisible()
  await page.getByRole('combobox', { name: 'Column' }).click()
  await page.getByRole('option', { name: 'Unit', exact: true }).click()
  await expect(rowsRead(grid)).toHaveCount(6)
  expect(page.url()).not.toContain('filter=')
  // A column held to a few values is chosen among them, not written.
  await page.getByRole('combobox', { name: 'Value' }).click()
  await page.getByRole('option', { name: 'weeks', exact: true }).click()
  await expect(rowsRead(grid)).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Filter (1)' })).toBeVisible()
  // Several of them are a list of them.
  await page.getByRole('combobox', { name: 'Condition', exact: true }).click()
  await page.getByRole('option', { name: 'is one of', exact: true }).click()
  await expect(rowsRead(grid)).toHaveCount(6)
  await page.getByRole('combobox', { name: 'Value' }).click()
  await page.getByRole('option', { name: 'weeks', exact: true }).click()
  await page.getByRole('option', { name: 'months', exact: true }).click()
  await expect(rowsRead(grid)).toHaveCount(5) // all but the one audience kept for days
  // A condition left half made is gone when the panel closes, and the one that was made stays.
  await page.getByRole('button', { name: 'Condition', exact: true }).click()
  await expect(page.getByRole('combobox', { name: 'Column' })).toHaveCount(2)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Filter (1)' }).click()
  await expect(page.getByRole('combobox', { name: 'Column' })).toHaveCount(1)
  await accessible(page)
})

test('a number is asked as a number, and a moment is picked from a calendar', async ({ page }) => {
  await signIn(page, 'alice@example.com', '/data/campaigns/objectives')
  const grid = page.getByRole('grid', { name: 'Rows of objectives' })
  await expect(rowsRead(grid)).toHaveCount(6)
  await page.getByRole('button', { name: /^Filter/ }).click()
  const filter = page.getByRole('dialog', { name: /^Filter/ })
  await filter.getByRole('combobox', { name: 'Column' }).click()
  await page.getByRole('option', { name: 'Impressions owed', exact: true }).click()
  await filter.getByRole('combobox', { name: 'Condition', exact: true }).click()
  await page.getByRole('option', { name: 'is more than', exact: true }).click()
  // The input takes a number and nothing else: the letters are not written.
  await filter.getByRole('textbox', { name: 'Value' }).pressSequentially('25x00000')
  await expect(filter.getByRole('textbox', { name: 'Value' })).toHaveValue('2500000')
  await expect(rowsRead(grid)).toHaveCount(1)
  await expect(grid).toContainText('Quillon Furnishings Phoenix spring')
  expect(decodeURIComponent(page.url())).toContain('"op":"gt","value":2500000')
  // A moment is a day of the calendar and a time. The rows were all made a moment ago, so
  // none of them was made before the first of this month, and the filter is still open.
  await filter.getByRole('combobox', { name: 'Column' }).click()
  await page.getByRole('option', { name: 'Created at', exact: true }).click()
  await filter.getByRole('combobox', { name: 'Condition', exact: true }).click()
  await page.getByRole('option', { name: 'is less than', exact: true }).click()
  await expect(rowsRead(grid)).toHaveCount(6)
  await filter.getByRole('textbox', { name: 'Value' }).click()
  await filter.getByRole('button', { name: /^1 / }).first().click()
  await expect(filter.getByRole('textbox', { name: 'Value' })).toHaveValue(/-01 00:00$/)
  await expect(rowsRead(grid)).toHaveCount(0)
  await expect(filter).toBeVisible()
  await filter.getByRole('combobox', { name: 'Condition', exact: true }).click()
  await page.getByRole('option', { name: 'is at least', exact: true }).click()
  await expect(rowsRead(grid)).toHaveCount(6)
  await accessible(page)
})

test('a filter picks the rows a link reaches by their names', async ({ page }) => {
  await signIn(page, 'alice@example.com', '/data/campaigns/contracts')
  const grid = page.getByRole('grid', { name: 'Rows of contracts' })
  await expect(rowsRead(grid)).toHaveCount(3) // three contracts
  await page.getByRole('button', { name: /^Filter/ }).click()
  await page.getByRole('combobox', { name: 'Column' }).click()
  await page.getByRole('option', { name: 'Tenants', exact: true }).click()
  // The value is a list of the rows the reader may read, looked for by name: no key is typed.
  const rows = page.getByRole('combobox', { name: 'Rows' })
  await rows.click()
  await rows.fill('North')
  await page.getByRole('option', { name: 'Northwind', exact: true }).click()
  await expect(rowsRead(grid)).toHaveCount(2) // Northwind's two contracts
  await expect(grid).not.toContainText('NWW-2026-003 Hollis holiday run')
})

test('a filter asks of the columns of the rows a relation reaches', async ({ page }) => {
  await signIn(page, 'alice@example.com', '/data/campaigns/contracts')
  const grid = page.getByRole('grid', { name: 'Rows of contracts' })
  await page.getByRole('button', { name: /^Filter/ }).click()
  await page.getByRole('combobox', { name: 'Column' }).click()
  await page.getByRole('option', { name: 'Tenants', exact: true }).click()
  // The relation says what is asked of it: of the rows themselves, or of what they hold. What
  // they hold is asked on a line of its own, of the column they are named by to begin with.
  await page.getByRole('combobox', { name: 'Condition', exact: true }).click()
  await page.getByRole('option', { name: 'has no row whose', exact: true }).click()
  await expect(page.getByRole('combobox', { name: 'Their column' })).toHaveValue('Title')
  await page.getByLabel('Value').fill('Northwind')
  await expect(rowsRead(grid)).toHaveCount(1) // the contract of Northwind West
  await expect(grid).toContainText('NWW-2026-003 Hollis holiday run')
  // The address says what is asked of the rows the relation reaches, and of which of them.
  expect(decodeURIComponent(page.url())).toContain(
    '"where":{"column":"title","op":"eq","value":"Northwind"}'
  )
  await accessible(page)
})

test('a filter follows a relation of the rows it reaches, and stops where it must', async ({
  page,
}) => {
  await signIn(page, 'alice@example.com', '/data/campaigns/contracts')
  const grid = page.getByRole('grid', { name: 'Rows of contracts' })
  await page.getByRole('button', { name: /^Filter/ }).click()
  const filter = page.getByRole('dialog', { name: /^Filter/ })
  await filter.getByRole('combobox', { name: 'Column', exact: true }).click()
  await page.getByRole('option', { name: 'Tenants', exact: true }).click()
  await filter.getByRole('combobox', { name: 'Condition', exact: true }).click()
  await page.getByRole('option', { name: 'has a row whose', exact: true }).click()
  // The line under it asks of a tenant, and a tenant points at its parent — a tenant too.
  const column = filter.getByRole('combobox', { name: 'Their column' })
  const condition = filter.getByRole('combobox', { name: 'Their condition' })
  await column.click()
  await page.getByRole('option', { name: 'Parent', exact: true }).click()
  await condition.click()
  await page.getByRole('option', { name: 'points at a row whose', exact: true }).click()
  await expect(column).toHaveCount(2)
  await filter.getByLabel('Value').fill('Northwind')
  await expect(rowsRead(grid)).toHaveCount(1) // the contract of Northwind West
  await expect(grid).toContainText('NWW-2026-003 Hollis holiday run')
  expect(decodeURIComponent(page.url())).toContain(
    '"where":{"column":"parent_id","op":"has_any","value":null,"where":{"column":"title","op":"eq","value":"Northwind"}}'
  )
  // A parent has a parent, and it one: the ring has no end, so a condition follows three
  // relations, and the third is asked of its own rows — which are picked — and no further.
  await column.nth(1).click()
  await page.getByRole('option', { name: 'Parent', exact: true }).click()
  await condition.nth(1).click()
  await page.getByRole('option', { name: 'points at a row whose', exact: true }).click()
  await expect(column).toHaveCount(3)
  await column.nth(2).click()
  await page.getByRole('option', { name: 'Parent', exact: true }).click()
  await condition.nth(2).click()
  await expect(page.getByRole('option', { name: 'is', exact: true })).toBeVisible()
  await expect(page.getByRole('option', { name: /whose$/ })).toHaveCount(0)
  await page.getByRole('option', { name: 'is', exact: true }).click()
  await expect(filter.getByRole('combobox', { name: 'Rows' })).toBeVisible()
  await accessible(page)
})

test('a filter asks of the row a column points at', async ({ page }) => {
  await signIn(page, 'alice@example.com', '/data/campaigns/objectives')
  const grid = page.getByRole('grid', { name: 'Rows of objectives' })
  await page.getByRole('button', { name: /^Filter/ }).click()
  await page.getByRole('combobox', { name: 'Column' }).click()
  await page.getByRole('option', { name: 'Advertiser', exact: true }).click()
  // A column points at one row, so it is that row or none: only those two are offered.
  await page.getByRole('combobox', { name: 'Condition', exact: true }).click()
  await expect(page.getByRole('option', { name: 'has only rows whose' })).toHaveCount(0)
  await page.getByRole('option', { name: 'points at a row whose', exact: true }).click()
  await page.getByRole('combobox', { name: 'Their condition' }).click()
  await page.getByRole('option', { name: 'contains', exact: true }).click()
  await page.getByLabel('Value').fill('Quillon')
  await expect(rowsRead(grid)).toHaveCount(2) // the two Quillon objectives
})

test('a column the site draws its own way is drawn by the site', async ({ page }) => {
  await signIn(page, 'alice@example.com', '/data/audiences/audiences')
  const grid = page.getByRole('grid', { name: 'Rows of audiences' })
  // A wide window: the columns at the right of a long table are drawn as they come into view.
  await page.setViewportSize({ width: 2200, height: 900 })
  await expect(grid).toContainText('visit_count is at least 2')
  await expect(grid).not.toContainText('"visit_count"')
})

test('the site draws its own many-to-many picker, and it finds a row by any column', async ({
  page,
}) => {
  await signIn(page, 'alice@example.com', '/data/campaigns/contracts/new')
  const picker = page.getByRole('combobox', { name: 'Tenants' })
  await picker.click()
  await expect(page.getByRole('option', { name: 'Northwind', exact: true })).toBeVisible()
  // The group a tenant belongs to is a column of its own: the picker looks in it.
  await picker.fill('tenant_northwind_west')
  await expect(page.getByRole('option', { name: 'Northwind West', exact: true })).toBeVisible()
  await expect(page.getByRole('option', { name: 'Northwind', exact: true })).toHaveCount(0)
})

test('a JSON column of a row is drawn by the JSON editor, and not complained about', async ({
  page,
}) => {
  await signIn(page, 'alice@example.com', '/data/audiences/audiences')
  await page
    .getByRole('button', { name: /^Open row/ })
    .first()
    .click()
  await expect(page.getByLabel('Data filter')).toBeVisible()
  await expect(page.getByText('Unknown field type')).toHaveCount(0)
})

test('a PostGIS boundary is drawn by the site, and the GeoJSON written is what PostGIS keeps', async ({
  page,
}) => {
  await signIn(page, 'admin@example.com', '/data/places/geoframes')
  const grid = page.getByRole('grid', { name: 'Rows of geoframes' })
  await expect(grid.getByRole('img', { name: /A boundary of/ }).first()).toBeVisible()
  await grid
    .getByRole('row', { name: /EF~34273/ })
    .getByRole('button', { name: /Open row/ })
    .click()
  const written = page.getByLabel('Boundary as GeoJSON')
  await expect(written).toContainText('MultiPolygon')
  await expect(page.getByRole('img', { name: /A boundary of/ })).toBeVisible()
  await written.fill(
    JSON.stringify({
      type: 'MultiPolygon',
      coordinates: [
        [
          [
            [-112.3, 33.46],
            [-112.299, 33.46],
            [-112.299, 33.461],
            [-112.3, 33.46],
          ],
        ],
      ],
    })
  )
  await page.getByRole('button', { name: 'Save this row…' }).click()
  await run(page, /UPDATE "places"\."geoframes" SET "boundary" = \$1/)
  // PostGIS works the area out from the boundary written: half the square, on the ground.
  await expect(page.getByLabel('Acres')).toHaveValue(/^1\.2\d$/)
  await accessible(page)
})

/** The first cell of the grid that may be written and holds something, and the first that may not. */
const cells = (page: import('@playwright/test').Page) =>
  page.evaluate(() => {
    const all = [...document.querySelectorAll('[role="gridcell"]')]
    const holds = (cell: Element) => (cell.textContent ?? '').trim() !== ''
    return {
      writable: all.findIndex(
        (cell) => cell.getAttribute('aria-readonly') !== 'true' && holds(cell)
      ),
      readonly: all.findIndex(
        (cell) => cell.getAttribute('aria-readonly') === 'true' && holds(cell)
      ),
    }
  })

test('a click writes in a cell the reader may write, and only chooses one they may not', async ({
  page,
}) => {
  await signIn(page, 'alice@example.com', '/data/campaigns/objectives')
  const grid = page.getByRole('grid', { name: 'Rows of objectives' })
  await expect(grid).toBeVisible()
  const { writable } = await cells(page)
  await page.getByRole('gridcell').nth(writable).click()
  await expect(page.locator('.rdg-editor-container')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(page.locator('.rdg-editor-container')).toHaveCount(0)
  // A cell that may not be written — the row's number — is chosen, and nothing else: no
  // editor opens, and the row's page is not opened.
  await page.getByRole('gridcell').nth(0).click()
  await expect(page.locator('.rdg-editor-container')).toHaveCount(0)
  expect(page.url()).toContain('/data/campaigns/objectives')
  expect(page.url()).not.toContain('/data/campaigns/objectives/')
  await expect(page.getByRole('button', { name: 'Save changes…' })).toHaveCount(0)
})

test('a viewer is offered no cell to write in, and a double-click opens the row', async ({
  page,
}) => {
  await signIn(page, 'carol@example.com', '/data/campaigns/objectives')
  const grid = page.getByRole('grid', { name: 'Rows of objectives' })
  await expect(grid).toBeVisible()
  const cell = page.getByRole('gridcell', { name: 'Hollis holiday appliance run' })
  await cell.click()
  await expect(page.locator('.rdg-editor-container')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Save changes…' })).toHaveCount(0)
  expect(page.url()).not.toContain('/data/campaigns/objectives/')
  // A cell with nothing to write in opens the row's page, which is drawn from what may be read.
  await cell.dblclick()
  await expect(page.getByLabel('Impressions owed')).toBeVisible()
})

test('a block pasted over a cell is spread over the rows and columns it covers', async ({
  page,
}) => {
  await signIn(page, 'alice@example.com', '/data/campaigns/objectives')
  const grid = page.getByRole('grid', { name: 'Rows of objectives' })
  await expect(grid).toBeVisible()
  const start = page.getByRole('gridcell', { name: 'QF-PDX' })
  await start.click()
  await page.keyboard.press('Escape')
  await page.evaluate(() => {
    const dt = new DataTransfer()
    dt.setData('text/plain', 'AA\t12.5\nBB\t9')
    document.activeElement?.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })
    )
  })
  // The four cells are staged, each on its own row, and taken back and made again one at a time.
  const bar = page.getByRole('status').filter({ hasText: '2 rows are changed' })
  await expect(bar).toContainText('Insight prefix: QF-PDX → AA')
  await expect(bar).toContainText('CPM: 18.00 → 12.5')
  await expect(bar).toContainText('Insight prefix: TR-TI → BB')
  await expect(bar).toContainText('CPM: empty → 9')
  await page.keyboard.press('Control+z')
  await expect(bar).not.toContainText('CPM: empty → 9')
  await page.keyboard.press('Control+y')
  await expect(bar).toContainText('CPM: empty → 9')
  // One cell is put back on its own; the rest are written as one transaction.
  await page.getByRole('button', { name: 'Put CPM back' }).first().click()
  await expect(bar).not.toContainText('CPM: 18.00 → 12.5')
  await page.getByRole('button', { name: 'Save changes…' }).click()
  await expect(page.getByRole('dialog').getByLabel('What the change does')).toContainText(
    'Insight prefix: QF-PDX → AA'
  )
  await page.getByRole('button', { name: 'Show the SQL' }).click()
  await press(page)
  await expect(grid.getByRole('gridcell', { name: 'AA', exact: true })).toBeVisible()
  await expect(grid.getByRole('gridcell', { name: 'BB', exact: true })).toBeVisible()
})

test('the empty row at the end makes a row, and it is written as an INSERT', async ({ page }) => {
  await signIn(page, 'alice@example.com', '/data/campaigns/objectives')
  const grid = page.getByRole('grid', { name: 'Rows of objectives' })
  await expect(grid).toBeVisible()
  const empty = grid.locator('.rdg-row.blank')
  await expect(empty).toHaveCount(1)
  // The first column that may be written, in the empty row.
  const at = await empty.evaluate((row) =>
    [...row.querySelectorAll('[role="gridcell"]')].findIndex(
      (cell) => cell.getAttribute('aria-readonly') !== 'true'
    )
  )
  await empty.getByRole('gridcell').nth(at).click()
  await page.keyboard.type('An objective made in the grid')
  await page.keyboard.press('Enter')
  const bar = page.getByRole('status').filter({ hasText: 'One row is changed' })
  await expect(bar).toContainText('New row —')
  // A row to be made waits with the others, and the pane says the table holds a change.
  await expect(
    page.getByRole('navigation', { name: 'Pane' }).getByLabel('Changes not yet written')
  ).toHaveCount(1)
  await page.getByRole('button', { name: 'Save changes…' }).click()
  await page.getByRole('button', { name: 'Show the SQL' }).click()
  await expect(page.getByRole('dialog').getByLabel('Statement')).toContainText(
    'INSERT INTO "campaigns"."objectives"'
  )
  await press(page)
  await expect(rowsRead(grid)).toHaveCount(7)
  await expect(grid).toContainText('An objective made in the grid')
})

test('a column’s heading sorts by it and holds values out', async ({ page }) => {
  await signIn(page, 'alice@example.com', '/data/campaigns/objectives')
  const grid = page.getByRole('grid', { name: 'Rows of objectives' })
  await expect(rowsRead(grid)).toHaveCount(6)
  await page.getByRole('button', { name: 'Advertiser options' }).click()
  await page.getByRole('menuitem', { name: 'Sort ascending' }).click()
  await expect(page).toHaveURL(/sort=/)
  await expect(page.locator('.mantine-Pill-root').filter({ hasText: 'Sorted by' })).toContainText(
    'Sorted by Advertiser'
  )
  // The values are the rows in view, counted; one is held out, and stays in the list unchecked.
  await page.getByRole('button', { name: 'Advertiser options' }).click()
  const value = page.getByRole('checkbox', { name: 'Quillon Home Furnishings' })
  await expect(value).toBeChecked()
  await value.uncheck()
  await expect(rowsRead(grid)).toHaveCount(4)
  await expect(
    page.locator('.mantine-Pill-root').filter({ hasText: 'Advertiser is none of' })
  ).toContainText('Advertiser is none of Quillon Home Furnishings')
  await expect(page.getByRole('checkbox', { name: 'Quillon Home Furnishings' })).not.toBeChecked()
  // It is one condition of the filter the panel builds.
  await page.getByRole('button', { name: /^Filter \(1\)/ }).click()
  await expect(page.getByRole('combobox', { name: 'Column' })).toHaveValue('Advertiser')
})

test('saving as you go writes a change at once, and takes it back', async ({ page }) => {
  await signIn(page, 'alice@example.com', '/data/campaigns/objectives')
  await page.goto('/#/settings')
  await page.getByRole('radio', { name: /Save as I go/ }).check({ force: true })
  await page.goto('/#/data/campaigns/objectives')
  const grid = page.getByRole('grid', { name: 'Rows of objectives' })
  await expect(grid).toBeVisible()
  const cell = page.getByRole('gridcell', { name: 'QF-PDX' })
  await cell.click()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.type('QF-GO')
  await page.keyboard.press('Enter')
  // Nothing waits: the row is read again with the change, and nothing is staged.
  await expect(page.getByRole('gridcell', { name: 'QF-GO', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save changes…' })).toHaveCount(0)
  const saved = page.locator('.mantine-Notification-root').filter({ hasText: 'saved' })
  await expect(saved).toContainText('Change Insight prefix')
  // What ran is still to be seen.
  await saved.getByRole('button', { name: 'Show the SQL' }).click()
  await expect(page.getByRole('dialog').getByLabel('Statement')).toContainText(
    'UPDATE "campaigns"."objectives" SET "insight_prefix" = $1'
  )
  await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).last().click()
  // And the change is taken back: the row holds what it did.
  await page.getByRole('button', { name: 'Take back' }).click()
  await expect(page.getByRole('gridcell', { name: 'QF-PDX', exact: true })).toBeVisible()
  await expect(page.getByRole('gridcell', { name: 'QF-GO', exact: true })).toHaveCount(0)
  // A write PostgreSQL refuses is told, and the change waits with the row it was made to.
  const cpm = page.getByRole('gridcell', { name: '18.00' }).first()
  await cpm.click()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.type('not a number')
  await page.keyboard.press('Enter')
  await expect(
    page.locator('.mantine-Notification-root').filter({ hasText: 'Not saved' })
  ).toContainText('invalid input syntax')
  const bar = page.getByRole('status').filter({ hasText: 'One row is changed' })
  await expect(bar.getByRole('alert')).toContainText('invalid input syntax')
  await bar.getByRole('button', { name: 'Discard the changes' }).click()
  await expect(page.getByRole('gridcell', { name: '18.00' }).first()).toBeVisible()
  // The choice is the reader's own: it is there in the next browser.
  await page.reload()
  await page.goto('/#/settings')
  await expect(page.getByRole('radio', { name: /Save as I go/ })).toBeChecked()
})

test('a row made as you go is written whole when it is mended, and taken back', async ({
  page,
}) => {
  await signIn(page, 'alice@example.com', '/data/campaigns/advertisers')
  await page.goto('/#/settings')
  await page.getByRole('radio', { name: /Save as I go/ }).check({ force: true })
  await page.goto('/#/data/campaigns/advertisers')
  const grid = page.getByRole('grid', { name: 'Rows of advertisers' })
  await expect(grid).toBeVisible()
  const before = await rowsRead(grid).count()
  // The first cell of the empty row: an advertiser with a title and no tenant is refused
  // by the row policy, and waits with the refusal beside it.
  const empty = grid.locator('.rdg-row.blank')
  const title = await empty.evaluate((row) =>
    [...row.querySelectorAll('[role="gridcell"]')].findIndex(
      (cell) => cell.getAttribute('aria-readonly') !== 'true'
    )
  )
  await empty.getByRole('gridcell').nth(title).click()
  await page.keyboard.type('Made as I went Ltd')
  await page.keyboard.press('Enter')
  const bar = page.getByRole('status').filter({ hasText: 'One row is changed' })
  await expect(bar.getByRole('alert')).toContainText('row-level security policy')
  // The tenant is chosen in its own cell: the row is written as it is drawn, whole.
  await grid
    .locator('.rdg-row.made')
    .getByRole('gridcell')
    .nth(title + 1)
    .click()
  await page.getByRole('option', { name: 'Northwind', exact: true }).click()
  await expect(grid).toContainText('Made as I went Ltd')
  await expect(rowsRead(grid)).toHaveCount(before + 1)
  await expect(page.getByRole('button', { name: 'Save changes…' })).toHaveCount(0)
  // What was made is taken back: the row is gone.
  await page.getByRole('button', { name: 'Take back' }).click()
  await expect(rowsRead(grid)).toHaveCount(before)
  await expect(grid).not.toContainText('Made as I went Ltd')
})

test('the gallery and the kanban draw the same rows', async ({ page }) => {
  await signIn(page, 'alice@example.com', '/data/audiences/audiences')
  await page.getByText('Gallery', { exact: true }).click()
  await expect(
    page.getByRole('button', { name: /Quillon Furnishings store visitors/ })
  ).toBeVisible()
  await page.goto('/#/data/audiences/audiences?kind=%22kanban%22&group=%22ttl_unit%22')
  await expect(page.getByText('days', { exact: true })).toBeVisible()
})

test('a layout is saved as a shown INSERT into platform.layouts', async ({ page }) => {
  await signIn(page, 'alice@example.com', '/data/places/markets')
  await page.getByRole('button', { name: 'Layouts' }).click()
  await page.getByRole('menuitem', { name: 'Save this layout…' }).click()
  await page.getByLabel('Layout name').fill('Markets by title')
  await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click()
  await run(page, /INSERT INTO platform\.layouts/)
  await expect(page.getByRole('button', { name: 'Layouts (1)' })).toBeVisible()
})

test('one pane lists the tables and the views apart, and folds the join tables away', async ({
  page,
}) => {
  await signIn(page, 'alice@example.com', '/data/campaigns/objective_overview')
  const pane = page.getByRole('navigation', { name: 'Pane' })
  await expect(page.getByRole('link', { name: 'Data' })).toHaveAttribute('aria-current', 'page')
  // The view is open, and both kinds are listed: the heading of each part says which is which.
  await expect(pane.getByRole('link', { name: 'Objective overview' })).toHaveAttribute(
    'aria-current',
    'page'
  )
  await expect(pane.getByRole('region', { name: 'Tables' })).toBeVisible()
  await expect(pane.getByRole('region', { name: 'Views' })).toBeVisible()
  await expect(pane.getByRole('link', { name: 'Advertisers' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'New row' })).toHaveCount(0)

  // A view of another schema is in neither part.
  await expect(pane.getByRole('link', { name: 'Audience labels' })).toHaveCount(0)

  await pane.getByRole('link', { name: 'Advertisers' }).click()
  await expect(page.getByRole('button', { name: 'New row' })).toBeVisible()
  const joins = pane.getByRole('button', { name: 'Link tables' })
  await expect(joins).toHaveAttribute('aria-expanded', 'false')
  await expect(pane.getByRole('link', { name: 'Contract tenants' })).toBeHidden()
  await joins.click()
  await expect(pane.getByRole('link', { name: 'Contract tenants' })).toBeVisible()

  // Reading a view, a schema opens on its first view.
  await pane.getByRole('link', { name: 'Objective overview' }).click()
  await page.getByRole('combobox', { name: 'Schema' }).click()
  await page.getByRole('option', { name: 'Audiences' }).click()
  await expect(page.getByRole('grid', { name: 'Rows of audience_labels' })).toBeVisible()
  await expect(pane.getByRole('region', { name: 'Views' })).toBeVisible()
})

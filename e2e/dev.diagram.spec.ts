import { accessible, expect, signIn, test } from './fixtures.ts'

/**
 * The diagram of a schema: the cards, the keys between them, and the marks that say which
 * column holds a key and which column a key points at.
 */
test('the diagram says which column holds a key, and which a key points at', async ({ page }) => {
  await signIn(page, 'admin@example.com', '/admin/schemas/campaigns/diagram')
  // The legend says what the marks mean.
  await expect(page.getByText('a column that holds a key')).toBeVisible()
  await expect(page.getByText('a column a key points at')).toBeVisible()

  const card = page.locator('.diagram-table', { hasText: 'Advertisers' }).first()
  await expect(card).toBeVisible()
  // The column that holds the key is marked as one, and the one the key points at as the other.
  await expect(card.locator('.diagram-table-row.key .diagram-column-name')).toHaveText('tenant_id')
  await expect(card.locator('.diagram-table-row.pointed .diagram-column-name')).toHaveText('id')
  // The arrow leaves by the column that holds the key, and arrives at the one it points at.
  await expect(card.locator('.diagram-handle.out')).toHaveCount(1)
  await expect(card.locator('.diagram-handle.in')).toHaveCount(1)
  await accessible(page)
})

test('a card with many columns is folded, and a click opens it', async ({ page }) => {
  await signIn(page, 'admin@example.com', '/admin/schemas/campaigns/diagram')
  const card = page.locator('.diagram-table', { hasText: 'Objectives' }).first()
  await expect(card.getByText('9 more columns')).toBeVisible()
  await card.click()
  await expect(card.getByText('fewer columns')).toBeVisible()
  await expect(card.getByText('insight_prefix')).toBeVisible()
})

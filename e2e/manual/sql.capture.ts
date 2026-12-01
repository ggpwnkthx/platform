import type { Page } from '@playwright/test'
import { expect, signIn } from '../fixtures.ts'
import { chapter, test } from './shoot.ts'

const shot = chapter('sql')

/** Replaces what the editor holds with a script, typed as a person would. */
async function write(page: Page, script: string) {
  await page.getByRole('textbox', { name: 'SQL' }).click()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.press('Delete')
  await page.keyboard.type(script)
}

test('the SQL page', async ({ page }) => {
  await signIn(page, 'bob@example.com', '/sql')
  await expect(page.getByRole('textbox', { name: 'SQL' })).toContainText('SELECT current_user')
  await shot(page, '01-sql-page')

  // Completion: the tables and columns you may reach.
  await write(page, 'SELECT title FROM campaigns.adv')
  await expect(page.getByRole('listbox')).toBeVisible()
  await shot(page, '02-completion')
  await page.keyboard.press('Escape')

  // A script of two statements, run as one transaction.
  await write(
    page,
    'SELECT title FROM campaigns.advertisers;\nSELECT count(*) FROM campaigns.tenants;'
  )
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  await expect(page.getByRole('grid', { name: 'Rows of statement 2' })).toContainText('1')
  await shot(page, '03-results')

  // The plan PostgreSQL would follow.
  await write(page, "SELECT title FROM campaigns.advertisers WHERE title LIKE 'R%'")
  await page.getByRole('button', { name: 'Explain', exact: true }).click()
  await expect(
    page.getByText('QUERY PLAN').or(page.getByText(/Seq Scan|Index/).first())
  ).toBeVisible()
  await shot(page, '04-explain')
})

test('a statement PostgreSQL refuses', async ({ page }) => {
  await signIn(page, 'carol@example.com', '/sql')
  await write(page, 'SELECT name, cpm FROM campaigns.objectives')
  // Completion offers the table's name as it is typed; Escape puts the list away.
  await page.keyboard.press('Escape')
  await expect(page.getByRole('listbox')).toHaveCount(0)
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('42501')
  await shot(page, '05-refused')
})

import { expect, signIn } from '../fixtures.ts'
import { chapter, test } from './shoot.ts'

const shot = chapter('getting-started')
/** The top of the pane, where the schemas and tables are listed. */
const pane = { x: 0, y: 56, width: 260, height: 420 }
/** The pane down to the last link table, once they are unfolded. */
const linkTables = { ...pane, height: 480 }
/** The right of the header, with the menu of the person signed in open under it. */
const account = { x: 1000, y: 0, width: 400, height: 260 }
/** The right of the header itself: the Find… button, the colour scheme's and the name. */
const header = { x: 1090, y: 0, width: 310, height: 56 }

test('getting started', async ({ page }) => {
  // The development site's sign-in: one button for each demo person.
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
  await expect(page.getByRole('button', { name: /carol@example\.com/ })).toBeVisible()
  await shot(page, '01-sign-in')

  // The first page after signing in: the first table alice may read, of the first schema.
  await page.getByRole('button', { name: /alice@example\.com/ }).click()
  await expect(
    page.getByRole('grid', { name: 'Rows of audience_types' }).getByRole('row')
  ).toHaveCount(4)
  await shot(page, '02-layout')

  // The schema picker in the pane: another schema opens on the first table of its own.
  await page.getByRole('combobox', { name: 'Schema' }).click()
  const choices = page.getByRole('listbox')
  await expect(choices.getByRole('option', { name: 'Places' })).toBeVisible()
  await shot(page, '03-schema-picker', { clip: pane })
  await choices.getByRole('option', { name: 'Campaigns' }).click()
  await expect(
    page.getByRole('grid', { name: 'Rows of advertisers' }).getByRole('row')
  ).toHaveCount(6)

  // The link tables, folded away under the tables.
  const nav = page.getByRole('navigation', { name: 'Pane' })
  await nav.getByRole('button', { name: 'Link tables' }).click()
  await expect(nav.getByRole('link', { name: 'Contract tenants' })).toBeVisible()
  await expect(nav.getByRole('link', { name: 'Objective tenants' })).toBeVisible()
  await shot(page, '04-link-tables', { clip: linkTables })

  // A view, opened from the pane.
  // A view keeps no order of its own: it is sorted by its path, so the image is the same each time.
  await nav.getByRole('link', { name: 'Tenant paths' }).click()
  await page.goto('/#/data/campaigns/tenant_paths?sort=%5B%22path%22%5D')
  await expect(
    page.getByRole('grid', { name: 'Rows of tenant_paths' }).getByRole('row')
  ).toHaveCount(3)
  await shot(page, '05-views')

  // The command palette.
  await page.keyboard.press('ControlOrMeta+K')
  const find = page.getByRole('textbox', { name: 'Find' })
  await expect(find).toBeVisible()
  await find.fill('markets')
  await expect(page.getByRole('dialog').getByText('Rows of places.markets')).toBeVisible()
  await shot(page, '06-command-palette', { of: page.getByRole('dialog') })
  await page.getByRole('dialog').getByText('Rows of places.markets').click()
  await expect(page.getByRole('grid', { name: 'Rows of markets' })).toBeVisible()

  // Who is signed in, what they have chosen for themself, and signing out.
  await page.getByRole('button', { name: 'Signed in as alice@example.com' }).click()
  await expect(page.getByRole('menuitem', { name: 'Settings' })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Sign out' })).toBeVisible()
  await shot(page, '07-account-menu', { clip: account })
})

test('your settings', async ({ page }) => {
  await signIn(page, 'alice@example.com', '/settings')
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible()
  await expect(
    page.getByText(/What you have chosen for yourself, alice@example\.com/)
  ).toBeVisible()
  await shot(page, '10-settings')

  // The start page: the pages of the interface first, then every table alice may read.
  await page.getByRole('combobox', { name: 'Start page' }).click()
  const pages = page.getByRole('listbox')
  await expect(pages.getByRole('option', { name: 'Workflow' })).toBeVisible()
  await shot(page, '11-start-page', { of: pages, height: 260 })
  await pages.getByRole('option', { name: 'Workflow' }).click()
  // The choice is in force as it is made: the site's own address now opens the workflow.
  await page.goto('/#/')
  await expect(page).toHaveURL(/#\/workflow/)
})

test('light and dark', async ({ page }) => {
  await signIn(page, 'alice@example.com', '/data/campaigns/advertisers')
  // The button in the header, beside the reader's name. It says what it will do.
  const toggle = page.getByRole('button', { name: 'Dark mode' })
  await expect(toggle).toBeVisible()
  await shot(page, '08-color-scheme', { clip: header })
  await toggle.click()
  await expect(page.getByRole('button', { name: 'Light mode' })).toBeVisible()
  await shot(page, '09-dark-mode')
  // The choice is kept with the reader's settings: it is found again where they sign in.
  await page.reload()
  await expect(page.getByRole('button', { name: 'Light mode' })).toBeVisible()
})

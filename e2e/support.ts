import { expect, type Locator, type Page, test as base } from '@playwright/test'

/**
 * One page for each file, in order: a file starts with the example as it is installed, and
 * the database in its page remembers what the tests before did. Anything the page reports as an error — the
 * Content-Security-Policy's refusals among them — fails the test it happened in.
 */
const pages = new Map<string, Page>()
const errors: string[] = []
export const test = base.extend<{ app: Page }>({
  app: async ({ browser }, use, info) => {
    let shared = pages.get(info.file)
    if (!shared) {
      // The page is made in a context of its own: the accessibility checks need one.
      const context = await browser.newContext()
      shared = await context.newPage()
      shared.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text().slice(0, 300))
      })
      pages.set(info.file, shared)
      shared.on('pageerror', (error) => void errors.push(String(error).slice(0, 300)))
    }
    await use(shared)
    expect(errors.splice(0), 'the page reported errors').toEqual([])
  },
})
export { expect }

/**
 * Leaves the page, if it asks first: a change that is staged and not written is lost on
 * purpose, and the page says so before it goes.
 */
export const leave = async (page: Page) => {
  const dialog = page.getByRole('dialog', { name: 'Changes that are not written' })
  await dialog.waitFor({ state: 'visible', timeout: 3000 }).catch(() => undefined)
  if (await dialog.isVisible())
    await dialog.getByRole('button', { name: 'Leave and lose them' }).click()
}

/** Goes to a page of the interface. The address is a hash, so one document serves them all. */
export const go = async (page: Page, path: string) => {
  await page.goto(`/#${path}`)
  await leave(page)
}
export const address = (page: Page) => decodeURIComponent(page.url())
/** The statements a change shows before it runs: every one of them, in the order they run. */
export const statement = async (page: Page) =>
  (await page.locator('[data-statement] pre').allTextContents()).join('\n')
/** The values the statement holds, listed under it. */
export const values = async (page: Page) =>
  (await page.locator('.kit-statement__values').first().textContent({ timeout: 10_000 })) ?? ''
/** The dev mode's sign-in: the page is the identity provider, and a person is chosen. */
export const signInAs = async (page: Page, who: string) => {
  const person = page.getByRole('button', { name: who })
  const modules = page.getByRole('navigation', { name: 'Modules' })
  // The page keeps the person it was given, so a second sign-in may find none to make.
  await expect(person.or(modules).first()).toBeVisible({ timeout: 90_000 })
  if (await person.count()) await person.click()
  await expect(modules).toBeVisible({ timeout: 90_000 })
}
/** The rows of the grid. */
export const rows = (page: Page) => page.locator('.rdg-row')
/** A cell of a row, by its column's name: the name is the column's, the cell is the value. */
export const cell = async (page: Page, row: number, name: string) => {
  const names = await page.getByRole('columnheader').allTextContents()
  const at = names.findIndex((said) => said.startsWith(name))
  return page.locator('.rdg-row').nth(row).getByRole('gridcell').nth(at)
}

/** Closes the change that is open, if one is: the drawer stays open after it has run. */
export const closeChange = async (page: Page) => {
  const cancel = page.getByRole('button', { name: 'Cancel' })
  if (await cancel.count()) await cancel.click()
}

/** Answers a check of the form: the group by its name, and the answer it is given. */
export const check = async (scope: Page | Locator, name: string, answer: 'yes' | 'no' = 'yes') =>
  await scope.getByRole('group', { name }).getByRole('button', { name: answer }).click()

import AxeBuilder from '@axe-core/playwright'
import { expect, type Locator, type Page, test as base } from '@playwright/test'

/**
 * Every check runs under the site's own Content-Security-Policy, and fails on any
 * violation of it or any error the page reports.
 */
export const test = base.extend<{ watched: { violations: string[]; errors: string[] } }>({
  watched: [
    async ({ page }, use) => {
      const watched = { violations: [] as string[], errors: [] as string[] }
      await page.exposeFunction('reportViolation', (said: string) => watched.violations.push(said))
      // Chrome's own editing in the SQL editor (a selection typed over) writes a style
      // attribute inside the editor's shadow root; the policy blocks it and CodeMirror
      // redraws the line. That one is the browser's and is let pass; any other fails.
      // (The published site's policy blocks it too: the check is that nothing else is.)
      await page.addInitScript(() =>
        document.addEventListener('securitypolicyviolation', (e) => {
          const target = e.target as Node | null
          // A violation inside a shadow root is told of its host.
          if (
            e.violatedDirective === 'style-src-attr' &&
            target instanceof Element &&
            target.shadowRoot
          )
            return
          ;(window as unknown as { reportViolation(s: string): void }).reportViolation(
            `${e.violatedDirective} ${e.sourceFile}:${e.lineNumber}`
          )
        })
      )
      page.on('pageerror', (error) => watched.errors.push(String(error)))
      await use(watched)
      expect(watched.violations, 'Content-Security-Policy violations').toEqual([])
      expect(watched.errors, 'errors the page reported').toEqual([])
    },
    { auto: true },
  ],
})
export { expect }

/** Signs in to the dev mode as one of the people it offers, at an address of the site. */
export async function signIn(page: Page, person: string, at = '/') {
  await page.goto(at === '/' ? '/' : `/#${at}`)
  const menu = page.getByRole('button', { name: /^Signed in as/ })
  const chosen = page.getByRole('button', { name: new RegExp(person) })
  // The dev mode draws the page while PostgreSQL in it is still starting: it is one or the
  // other once it has.
  await expect(menu.or(chosen)).toBeVisible()
  if (await menu.isVisible()) {
    await menu.click()
    await page.getByRole('menuitem', { name: 'Sign out' }).click()
  }
  await chosen.click()
  await expect(page.getByRole('button', { name: `Signed in as ${person}` })).toBeVisible()
  if (at !== '/') await page.goto(`/#${at}`)
}

/**
 * The rows a grid has read: every row but the empty one at the end, which is there to make
 * a new row in, and which a reader who may not make one does not have.
 */
export const rowsRead = (grid: Locator) => grid.locator('.rdg-row:not(.blank)')

/** The dialog a change is shown in: the one that holds the statements, over whatever opened it. */
export const review = (page: Page) =>
  page
    .getByRole('dialog')
    .filter({ has: page.getByLabel('Statement') })
    .last()

/** The button of the statement dialog that runs what it shows, whatever the change calls it. */
export const press = (page: Page) =>
  review(page)
    .getByRole('button', { name: /^(Run|Save|Remove|Add|Make)\b/ })
    .click()

/**
 * The statement dialog: what will run, and the button that runs it. A change the interface
 * can say in words says them first, and keeps the SQL a click away.
 */
export async function run(page: Page, expected: RegExp) {
  const dialog = review(page)
  const show = dialog.getByRole('button', { name: 'Show the SQL' })
  if (await show.isVisible()) await show.click()
  await expect(dialog.getByLabel('Statement').first()).toContainText(expected)
  await press(page)
}

/**
 * axe over the page: no serious or critical violation.
 *
 * A panel that is still fading in is read half drawn: axe takes the text of a panel on its
 * way to full opacity for text of that colour, and finds the contrast short. So the page
 * is left to settle — two frames for a transition to start, and then for the transitions
 * that are running to end — before it is read.
 */
export async function accessible(page: Page) {
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
  )
  await page
    .waitForFunction(
      () => !document.getAnimations().some((one) => one instanceof CSSTransition),
      null,
      { timeout: 2_000 }
    )
    .catch(() => {})
  const found = await new AxeBuilder({ page }).analyze()
  const serious = found.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
  expect(
    serious.map(
      (v) =>
        `${v.id}: ${v.nodes
          .map((n) => n.target.join(' '))
          .slice(0, 3)
          .join(', ')}`
    )
  ).toEqual([])
}

import { fileURLToPath } from 'node:url'
import type { Locator, Page } from '@playwright/test'
import { expect, test as checked } from '../fixtures.ts'

/**
 * The checks' own test, with the page's clock set to one morning. PostgreSQL runs in the
 * page and reads that clock, so the demo rows' dates are the same on every run; the clock
 * runs on from there, so the seconds of a moment still differ, and are covered.
 */
export const test = checked.extend<{ clock: undefined }>({
  clock: [
    async ({ page }, use) => {
      await page.clock.install({ time: new Date('2026-12-01T09:00:00Z') })
      await use(undefined)
    },
    { auto: true },
  ],
})

/**
 * What every capture script shares: where an image is written, and how a page is made
 * still before it is taken. Nothing is added to the page; the site's Content-Security-Policy
 * would refuse it, and the shared fixture fails a capture on any violation.
 */
const images = fileURLToPath(new URL('../../docs/manual/images/', import.meta.url))

/** A value that changes from one run to the next: a moment, a row's id, a process. */
const uuid = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/
const moment = /\d{1,2}\/\d{1,2}\/\d{4},? \d{1,2}:\d{2}/
const stamp = /\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d/

/**
 * The parts of a page, or of one element of it, that differ between runs, to be covered in
 * the image. An element's image covers only what is inside it: a mask is drawn over
 * everything, so one of the page behind a dialog would show on the dialog.
 */
export function changing(page: Page | Locator): Locator[] {
  return [
    // A row's id, when it was made and changed: the card beside a row's form, and each version.
    page.getByText(uuid),
    page.getByText(moment),
    // A moment as PostgreSQL writes it, in a cell of a list.
    page.getByRole('gridcell', { name: stamp }),
    // The values a statement is given include the ids of the rows it writes.
    page.getByRole('table', { name: 'Values' }).getByRole('cell', { name: uuid }),
  ]
}

/**
 * Waits until the page has nothing left to do: nothing being read, no notification left
 * over from a change, no dialog on its way in or out.
 */
export async function settle(page: Page) {
  await expect(page.getByRole('status', { name: 'Reading' })).toHaveCount(0)
  await expect(page.getByText('Reading…')).toHaveCount(0)
  // A change that ran says so in a notification for a few seconds.
  await expect(page.locator('.mantine-Notification-root')).toHaveCount(0, { timeout: 15_000 })
  // The pointer is moved off whatever it last clicked, so nothing is drawn hovered.
  await page.mouse.move(4, 896)
  // A menu or a list fades in: the image waits until nothing on the page is still moving.
  await expect
    .poll(() =>
      page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length)
    )
    .toBe(0)
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
  )
}

/**
 * Waits until the cards of the workflow's drawing are laid out and still. The board is laid
 * out a moment after the page has read, and again whenever a flow, a name or a step's details
 * change what is drawn, so a picture is taken of a drawing that has come to rest.
 */
export async function drawn(page: Page) {
  const first = page.locator('.workflow-card').first()
  await expect(first).toBeVisible()
  let last = ''
  await expect
    .poll(async () => {
      const now = JSON.stringify(await first.boundingBox())
      const still = now === last
      last = now
      return still
    })
    .toBe(true)
}

/**
 * The capture of one chapter: `shot('01-grid-overview')` writes
 * `docs/manual/images/<chapter>/01-grid-overview.png`, of the window or of one element.
 */
export function chapter(name: string) {
  return async function shot(
    page: Page,
    file: string,
    options: {
      of?: Locator
      /** The top of the element alone, this many pixels of it: a drawer is the page's height. */
      height?: number
      clip?: { x: number; y: number; width: number; height: number }
      mask?: Locator[]
    } = {}
  ) {
    await settle(page)
    const path = `${images}${name}/${file}.png`
    const mask = [...changing(options.of ?? page), ...(options.mask ?? [])]
    const common = {
      path,
      animations: 'disabled',
      caret: 'hide',
      mask,
      maskColor: '#dee2e6',
    } as const
    if (options.of) {
      await expect(options.of).toBeVisible()
      const box = options.height ? await options.of.boundingBox() : null
      if (box)
        await page.screenshot({
          ...common,
          clip: { ...box, height: Math.min(box.height, options.height!) },
        })
      else await options.of.screenshot(common)
    } else await page.screenshot({ ...common, clip: options.clip })
  }
}

/** The dialog that shows a change's statements before they run. */
export const review = (page: Page) =>
  page.getByRole('dialog').filter({ has: page.getByLabel('Statement') })

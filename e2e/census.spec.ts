import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from '@playwright/test'
import { elements } from './census/elements.ts'
import { structure } from './census/structure.ts'
import { type Measured, offToken, properties, tokensOf } from './census/tokens.ts'

/**
 * The census, as a test: every value on the screen is a token's, and the pages of one
 * surface agree about their own measurements. The pages are the ones of
 * `e2e/census-plan.json`: the three people, at three widths, over every surface.
 *
 * The heights that are not tokens' are a text's own height: a tab whose word wraps, a
 * gallery card's name, the pane's item. They are named here, and every other value must be
 * the design's.
 */
const plan = JSON.parse(readFileSync(resolve(import.meta.dirname, 'census-plan.json'), 'utf8'))
const tokens = tokensOf()

/** The heights that are a text's own height, and not the design's: each with its reason. */
const textHeights = new Map<string, string>([
  ['54px', "the pane's item: its mark and its padding"],
  ['46.1px', 'a tab whose word is on one line'],
  ['66.3px', 'a tab whose word wraps at 900px'],
  ['86.4px', 'a tab whose word wraps at 390px'],
  ['42.1px', "a check's own choice"],
  ['48px', "a gallery card's name"],
  ['72px', "a gallery card's name, wrapped"],
  ['125.8px', 'a text area, of its own rows'],
  ['24px', 'the head of a group'],
])

const step = async (page: import('@playwright/test').Page, what: string) => {
  const [verb, ...rest] = what.split('=')
  const argument = rest.join('=')
  if (verb === 'click')
    await page
      .getByRole('button', { name: argument })
      .or(page.getByText(argument, { exact: true }))
      .first()
      .click()
  else if (verb === 'fill') {
    const [label, ...value] = argument.split('=')
    await page.getByLabel(label!, { exact: true }).first().fill(value.join('='))
  } else if (verb === 'choose') {
    const [label, ...value] = argument.split('=')
    await page.getByLabel(label!, { exact: true }).first().click()
    await page
      .getByRole('option', { name: value.join('=') })
      .first()
      .click()
  } else if (verb === 'press') await page.keyboard.press(argument)
  else if (verb === 'wait') await page.waitForTimeout(Number(argument))
  else if (verb === 'scroll') await page.locator(argument).first().scrollIntoViewIfNeeded()
  else if (verb === 'css') await page.locator(argument).first().click()
  else throw new Error(`an unknown step: ${what}`)
}

const settled = async (page: import('@playwright/test').Page) => {
  await page.waitForFunction(() => !document.querySelector('[aria-busy=true]'), null, {
    timeout: 20_000,
  })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(300)
  // The page's own width settles: the grid measures its columns after it is drawn, and a
  // page that is still measuring is not yet the page the reader sees.
  await page
    .waitForFunction(
      () => {
        const width = document.documentElement.scrollWidth
        const was = (window as unknown as { __width?: number }).__width
        ;(window as unknown as { __width?: number }).__width = width
        return was === undefined || was === width
      },
      null,
      { timeout: 10_000 }
    )
    .catch(() => {})
}

test.describe.configure({ mode: 'serial' })

// The census reads forty-seven pages, each of them opened and measured: it is given the
// time it takes, so that a runner slower than the machine it was written on does not fail
// it for being slow.
test.setTimeout(300_000)

test('every value on the screen is a token of DESIGN.md', async ({ browser, baseURL }) => {
  const findings: string[] = []
  const rowHeights = new Set<string>()
  const gaps = new Set<string>()
  const headers = new Set<string>()
  const labelToControl = new Set<string>()
  for (const run of plan) {
    const [width, height] = String(run.viewport).split('x').map(Number)
    const context = await browser.newContext({ viewport: { width: width!, height: height! } })
    const page = await context.newPage()
    let signedIn = run.who === 'none'
    for (const address of run.addresses) {
      const [path, ...steps] = address.split(' >> ').map((one: string) => one.trim())
      await page.goto(new URL(path, baseURL!).toString())
      if (!signedIn) {
        const person = page.getByRole('button', { name: run.who })
        await person.first().waitFor({ timeout: 60_000 })
        await person.first().click()
        // The sign-in is over when the frame is drawn: the page of the reader is in it.
        await page.locator('main').first().waitFor({ timeout: 60_000 })
        signedIn = true
        await page.goto(new URL(path, baseURL!).toString())
      }
      await page
        .locator(run.who === 'none' ? '.kit-title' : 'main')
        .first()
        .waitFor({ timeout: 30_000 })
      await settled(page)
      for (const one of steps) {
        await step(page, one)
        await settled(page)
      }
      const measured = (await page.evaluate(elements)) as Measured[]
      const shape = await page.evaluate(structure)
      for (const element of measured) {
        for (const property of properties) {
          if (!offToken(tokens, element, property)) continue
          const value = String(element[property as keyof Measured])
          if (property === 'height' && textHeights.has(value)) continue
          findings.push(
            `${property} ${value} on ${element.role} ${element.hint} "${element.text}" at ${address}`
          )
        }
      }
      for (const table of shape.tables)
        for (const height of table.rowHeights) rowHeights.add(height)
      for (const form of shape.forms) {
        for (const gap of form.gaps) gaps.add(`${gap}px at ${address} (${form.fields} fields)`)
        for (const gap of form.labelToControl)
          labelToControl.add(`${gap}px at ${address} (${form.fields} fields)`)
      }
      if (shape.header) headers.add(`${shape.header.height} at ${address} (${width})`)
      expect(
        shape.scrollsSideways,
        `the page scrolls sideways at ${address}: ${shape.sticksOut.join(', ')}`
      ).toBe(false)
    }
    await context.close()
  }
  expect(findings, 'values that are not a token of DESIGN.md').toEqual([])
  // The rows of every table are the design's row, and the fields of every form are the
  // design's apart: the pages of one surface agree.
  expect([...rowHeights], 'the heights of the rows of every table').toEqual(['40px'])
  expect(
    [...gaps].filter((gap) => !gap.startsWith('16px')),
    'the gaps between the fields of every form'
  ).toEqual([])
  expect(
    [...labelToControl].filter((gap) => !gap.startsWith('10px')),
    'the gaps between a label and its control'
  ).toEqual([])
  // The header of a page is the design's height, and a section is the design's apart. The
  // header grows when the title wraps, and it is never shorter than the design's.
  expect(
    [...headers].filter((one) => Number.parseFloat(one) < 64),
    'the height of the header of every page'
  ).toEqual([])
  expect(
    [
      ...new Set(
        [...headers].filter((one) => one.endsWith('(1440)')).map((one) => one.split(' at ')[0])
      ),
    ],
    'the height of the header of every page at 1440px'
  ).toEqual(['64px'])
})

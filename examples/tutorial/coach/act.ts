import { type Aim, find } from './find.ts'

/**
 * What the coach does when the reader asks to be shown: it does what a person would do —
 * go to a page, press a button, write in a box. It never runs a statement and never ends a
 * sign-in: what changes the database is the reader's own click on Run.
 *
 * A page is not always drawn when the reader asks: it may be reading its rows, or opening
 * the thing the last press asked for. So an action waits for what it points at to be there,
 * as a person would wait to see it before pressing it.
 */

/** How long an action waits for what it points at: eight seconds, in tenths of a second. */
const patience = 80

/** Does the work once what the aim finds is drawn, or gives up after a while. */
function when(aim: Aim, work: (el: Element) => void, tries = patience) {
  const el = find(aim)
  if (el) work(el)
  else if (tries > 0) setTimeout(() => when(aim, work, tries - 1), 100)
}

/** Goes to an address of the interface, as the address bar would. */
export function go(address: string) {
  const now = location.hash.replace(/^#/, '')
  if (now !== address) location.hash = address
}

/** Presses what an aim finds. */
export function click(aim: Aim) {
  when(aim, (el) => {
    if (el instanceof HTMLElement) el.click()
  })
}

/**
 * Writes into the box an aim finds, as typing does: the value is set the way the browser
 * sets it, and the box is told, so that whatever draws it reads what was written.
 */
export function type(aim: Aim, text: string) {
  when(aim, (el) => {
    if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement
    Object.getOwnPropertyDescriptor(proto.prototype, 'value')?.set?.call(el, text)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

/** After a moment: long enough for what was pressed above to be drawn. */
export function then(work: () => void, after = 300) {
  setTimeout(work, after)
}

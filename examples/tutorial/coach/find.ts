/**
 * Finding what a step points at. A step names a thing the way a person would — a button, a
 * box, a link, and the words it goes by — and this finds it in the page as it is now.
 *
 * Nothing here knows the interface's own classes or ids. What a person can find by its role
 * and its name is what the browser checks find too, so the tour breaks where they do, and
 * not silently in between.
 */
export interface Aim {
  /** What it is, by the role a person would name it by. */
  role?: string
  /** Or a selector, for what has no role of its own. */
  css?: string
  /** The words it goes by: exactly these, or a pattern. Left out, anything of that role. */
  name?: string | RegExp
  /** The words it holds, for what is not named but says something: the innermost element with them. */
  text?: string | RegExp
  /** Look only inside this. */
  within?: Aim
  /** Which of several: the first is 0. */
  nth?: number
}

/** What each role is drawn as, where a page may draw it with more than one element. */
const roles: Record<string, string> = {
  alert: '[role="alert"]',
  banner: 'header, [role="banner"]',
  button: 'button, [role="button"], input[type="button"], input[type="submit"]',
  checkbox: 'input[type="checkbox"], [role="checkbox"]',
  columnheader: '[role="columnheader"], th',
  combobox: '[role="combobox"], select',
  dialog: '[role="dialog"], dialog',
  grid: '[role="grid"], [role="treegrid"], table',
  gridcell: '[role="gridcell"], td',
  heading: 'h1, h2, h3, h4, h5, h6, [role="heading"]',
  link: 'a[href], [role="link"]',
  listbox: '[role="listbox"]',
  main: 'main, [role="main"]',
  menuitem: '[role="menuitem"]',
  navigation: 'nav, [role="navigation"]',
  option: '[role="option"]',
  radio: 'input[type="radio"], [role="radio"]',
  region: 'section[aria-label], [role="region"]',
  row: '[role="row"], tr',
  status: '[role="status"]',
  switch: '[role="switch"], input[type="checkbox"][role="switch"]',
  tab: '[role="tab"]',
  table: 'table',
  textbox:
    'input:not([type]), input[type="text"], input[type="search"], input[type="email"], input[type="number"], input[type="date"], input[type="datetime-local"], textarea, [role="textbox"], [contenteditable="true"]',
}

/** Words as one line of them: what a name is compared as. */
export const tidy = (said: string) => said.replace(/\s+/g, ' ').trim()

/** Whether a thing is drawn where the reader could see it. */
function shown(el: Element): boolean {
  if (!el.isConnected || el.closest('[data-coach]')) return false
  const box = el.getBoundingClientRect()
  if (box.width === 0 && box.height === 0) return false
  const style = getComputedStyle(el)
  return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0'
}

/**
 * What a thing is called: what it says of itself, what it is labelled by, the label of the
 * box it is, or the words inside it — as far as a person reading the page would say.
 */
export function nameOf(el: Element): string {
  const own = el.getAttribute('aria-label')
  if (own) return tidy(own)
  const by = el.getAttribute('aria-labelledby')
  if (by) {
    const said = by
      .split(/\s+/)
      .map((id) => document.getElementById(id)?.textContent ?? '')
      .join(' ')
    if (tidy(said)) return tidy(said)
  }
  const labels = (el as HTMLInputElement).labels
  if (labels?.length) return tidy([...labels].map((label) => label.textContent ?? '').join(' '))
  const title = el.getAttribute('title')
  if (title) return tidy(title)
  if (el instanceof HTMLInputElement && (el.type === 'button' || el.type === 'submit'))
    return tidy(el.value)
  return tidy(el.textContent ?? '')
}

/** Whether the words match: exactly, whatever the case, or as a pattern. */
const says = (said: string, wanted: string | RegExp) =>
  typeof wanted === 'string' ? said.toLowerCase() === wanted.toLowerCase() : wanted.test(said)

/** Whether a thing holds the words, and no smaller thing inside it holds them too. */
function holds(el: Element, wanted: string | RegExp): boolean {
  const said = tidy(el.textContent ?? '')
  if (!says(said, wanted)) return false
  return ![...el.children].some((child) => says(tidy(child.textContent ?? ''), wanted))
}

/** Everything an aim finds, in the order the page draws them. */
export function findAll(aim: Aim): Element[] {
  const scope = aim.within ? find(aim.within) : document
  if (!scope) return []
  const selector = aim.css ?? (aim.role ? (roles[aim.role] ?? `[role="${aim.role}"]`) : '*')
  const found = [...scope.querySelectorAll(selector)].filter(
    (el) =>
      shown(el) &&
      (aim.name === undefined || says(nameOf(el), aim.name)) &&
      (aim.text === undefined || holds(el, aim.text))
  )
  return found
}

/** What an aim finds: the one it names, or nothing. */
export function find(aim: Aim): Element | null {
  return findAll(aim)[aim.nth ?? 0] ?? null
}

import { useSyncExternalStore } from 'react'
import { type Aim, find, findAll, tidy } from './find.ts'

/**
 * What the page is like now, and what has happened in it since the step began. A step asks
 * this what it needs to know — where the reader is, who is signed in, what is open — and
 * nothing here reaches into the interface: it reads the page as a person sees it.
 */
export interface Moment {
  /** The address now: the path, and what is asked of it. */
  path: string
  search: URLSearchParams
  /** Every address the reader has been at since the step began, the one now last. */
  visited: string[]
  /** Who is signed in, by the name the header shows; nobody, on the sign-in screen. */
  signed: string | null
  /** Who was signed in when the step began. */
  signedBefore: string | null
  /** The scheme the page is drawn in, and the one it was drawn in when the step began. */
  scheme: string | null
  schemeBefore: string | null
  /** Whether the dialog that shows a change's statements is open, and whether it holds a refusal. */
  dialogOpen: boolean
  refused: boolean
  /**
   * Whether the page last showed a change written as it was made, rather than waiting to be
   * reviewed: the reader's settings choose between the two, and a chapter about a change that
   * waits has nothing to point at where they write at once.
   */
  savedAtOnce: boolean
  /** How many times that dialog has been opened, and how many times its Run has been pressed. */
  dialogs: number
  ran: number
  /** The notifications shown since the step began. */
  notices: string[]
  /** How long the step has been shown, in milliseconds. */
  since: number
  /** What an aim finds in the page now, and all that it finds. */
  find(aim: Aim): Element | null
  findAll(aim: Aim): Element[]
  /** The words of what an aim finds. */
  text(aim: Aim): string
}

let version = 0
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
/** What a read of the page is keyed by: it changes whenever anything the coach watches has. */
export const useWatch = () => useSyncExternalStore(subscribe, () => version)

let began = 0
let visited: string[] = []
let notices: string[] = []
let dialogs = 0
let ran = 0
let dialogWas = false
let schemeBefore: string | null = null
let signedBefore: string | null = null
/**
 * How the page last showed a change being saved. It is not forgotten when a step begins: it
 * is what the settings hold, and it is told by what a person is shown — a notification that
 * says a change was saved, or the bar that says one is not yet written.
 */
let savedAtOnce = false
/**
 * The notifications already taken in. What one says of how changes are saved is taken when
 * it is shown, and not read again while it stays on the page: a notification left from a
 * change made before the settings were changed says nothing of how they are now.
 */
const taken = new WeakSet<Element>()

/** The address as the interface's router holds it: what follows the `#`. */
const address = () => {
  const hash = location.hash.replace(/^#/, '') || '/'
  const at = hash.indexOf('?')
  return {
    key: hash,
    path: (at === -1 ? hash : hash.slice(0, at)) || '/',
    search: new URLSearchParams(at === -1 ? '' : hash.slice(at + 1)),
  }
}

const schemeNow = () => document.documentElement.getAttribute('data-mantine-color-scheme')

/** Who is signed in, by the name the header's menu goes by. */
const signedNow = () =>
  find({ role: 'button', name: /^Signed in as / })
    ?.getAttribute('aria-label')
    ?.slice(13) ?? null

/** The one dialog every write passes through: the one that shows the statements it will run. */
const changeDialog = () =>
  [...document.querySelectorAll('[role="dialog"]')].find((dialog) =>
    dialog.querySelector('[aria-label="Statement"]')
  ) ?? null

/** What a tick of the watch takes in: the address, the dialog, the notifications. */
function look() {
  const { key } = address()
  if (key !== visited.at(-1)) visited.push(key)
  const dialog = changeDialog()
  if (dialog && !dialogWas) dialogs += 1
  dialogWas = !!dialog
  // The bar under a grid that says a change is not yet written is the page saying it waits…
  if (
    [...document.querySelectorAll('[role="status"]')].some((el) =>
      /not yet written/i.test(tidy(el.textContent ?? ''))
    )
  )
    savedAtOnce = false
  for (const el of document.querySelectorAll('.mantine-Notification-root')) {
    const said = tidy(el.textContent ?? '')
    if (!said) continue
    if (!notices.includes(said)) notices.push(said)
    if (taken.has(el)) continue
    taken.add(el)
    // …and a notification that says a change was saved is the page saying that it writes as
    // it goes. It is read last: such a bar is drawn for a moment before the change is written.
    if (/: saved\./.test(said)) savedAtOnce = true
  }
}

let queued = 0
/** Looks again on the next frame: a burst of changes is one look. */
function schedule() {
  if (queued) return
  queued = requestAnimationFrame(() => {
    queued = 0
    look()
    version += 1
    for (const listener of listeners) listener()
  })
}

/**
 * Begins a step: what has happened is forgotten, so that a step is done by what the reader
 * does while it is shown, and not by what they did before it.
 */
export function begin() {
  began = performance.now()
  visited = [address().key]
  notices = []
  dialogs = 0
  ran = 0
  dialogWas = !!changeDialog()
  schemeBefore = schemeNow()
  signedBefore = signedNow()
}

/** The page as it is now. */
export function moment(): Moment {
  const { path, search } = address()
  const dialog = changeDialog()
  return {
    path,
    search,
    visited: [...visited],
    signed: signedNow(),
    signedBefore,
    scheme: schemeNow(),
    schemeBefore,
    dialogOpen: !!dialog,
    refused: !!dialog?.querySelector('[role="alert"]'),
    savedAtOnce,
    dialogs,
    ran,
    notices: [...notices],
    since: performance.now() - began,
    find,
    findAll,
    text: (aim) => {
      const el = find(aim)
      return el ? tidy(el.textContent ?? '') : ''
    },
  }
}

/**
 * The watch itself: it is started when the module is imported, which is before the first
 * paint, so that nothing a reader does in the first moment is missed. The page's own
 * router writes the address with the history's own calls, which raise no event, so the
 * address is taken on every look rather than waited for.
 */
if (typeof document !== 'undefined') {
  document.addEventListener(
    'click',
    (event) => {
      ranOnce(event.target)
      schedule()
    },
    true
  )
  document.addEventListener('input', schedule, true)
  document.addEventListener('keydown', schedule, true)
  document.addEventListener('scroll', schedule, { capture: true, passive: true })
  window.addEventListener('hashchange', schedule)
  window.addEventListener('popstate', schedule)
  window.addEventListener('resize', schedule)
  new MutationObserver(schedule).observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    characterData: true,
  })
  // A frame is not drawn for a tab in the background, and a value written into a box
  // changes no node: the slow beat is what keeps the watch honest in both.
  setInterval(() => {
    look()
    version += 1
    for (const listener of listeners) listener()
  }, 1000)
}

/** A click on the button that runs what the dialog shows: one write was asked for. */
function ranOnce(target: EventTarget | null) {
  if (!(target instanceof Element)) return
  const button = target.closest('button, [role="button"]')
  if (!button || !/^(Run|Save|Remove|Add|Make)\b/.test(tidy(button.textContent ?? ''))) return
  if (button.closest('[role="dialog"]')?.querySelector('[aria-label="Statement"]')) ran += 1
}

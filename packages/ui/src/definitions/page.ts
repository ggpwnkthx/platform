import type { ReactElement } from 'react'

/**
 * The mark of a thing made by define*(): the symbol is not exported, so no hand can write
 * it, and the registry refuses one that was made any other way.
 */
declare const made: unique symbol
const defined = new WeakSet<object>()

export interface Page<Config = unknown> {
  readonly [made]: 'page'
  /** Where the page is: the address, in the hash. */
  readonly path: string
  /** What the page is called, in the header. */
  readonly title: string
  /** The surface that draws it. A reference, never markup. */
  readonly surface: (props: { config: Config }) => ReactElement | null
  readonly config: Config
}

/** A page of the interface: where it is, what it is called, and the surface that draws it. */
export function definePage<Config>(spec: Omit<Page<Config>, typeof made>): Page<Config> {
  const page = Object.freeze({ ...spec }) as Page<Config>
  defined.add(page)
  return page
}

/** What the shell asks before it draws: a page cast into the type is refused here. */
export function assertDefined(page: Page): void {
  if (!defined.has(page)) throw new Error(`${page.path}: not made by definePage()`)
}

const registry = new Map<string, Page>()

/** A page joins the registry: from then on it has an address. */
export function register<Config>(page: Page<Config>): Page<Config> {
  assertDefined(page as Page)
  registry.set(page.path, page as unknown as Page)
  return page
}

/** The page at that path, or nothing: a page that is not in the registry has no address. */
export const pageAt = (path: string) => registry.get(path)

/** Every page the interface has. */
export const pages = () => [...registry.values()]

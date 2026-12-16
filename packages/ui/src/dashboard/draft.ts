import { type Draft, readWidgets } from './model.ts'

/**
 * The draft a builder was left holding, kept in the browser until it is saved or thrown
 * away.
 *
 * Nothing of a draft is written to the database as it is made: saving is a shown statement.
 * A page that is closed or reloaded mid-way would lose the draft, though, so the browser
 * keeps it beside the dashboard it is of — under the version it was made from, so that a
 * draft of a dashboard somebody else has saved since is not offered as if it were current.
 */

/** What is kept: the version of the dashboard the draft was made from, and the draft. */
interface Kept {
  base: number | null
  draft: {
    name: unknown
    notes: unknown
    shared_with: unknown
    widgets: unknown
  }
}

/** The name a draft is kept under: a dashboard by its id, and a dashboard not made yet as `new`. */
const nameOf = (id: string | null) => `platform.draft.${id ?? 'new'}`

/** The browser's own storage, where a draft is kept; nothing where the browser keeps none. */
function shelf(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

/** What a draft is kept in: the browser's own storage, or another one that stands for it. */
type Shelf = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

/**
 * The draft kept for a dashboard, where it was made from the version given and can still be
 * read. Nothing otherwise — and what cannot be read is forgotten, so that it is not met again.
 */
export function keptDraft(
  id: string | null,
  base: number | null,
  store: Shelf | null = shelf()
): Draft | null {
  if (!store) return null
  const name = nameOf(id)
  let held: Kept | null = null
  try {
    held = JSON.parse(store.getItem(name) ?? 'null') as Kept | null
  } catch {
    held = null
  }
  if (!held || typeof held !== 'object') return null
  const { name: title, notes, shared_with: shared, widgets } = held.draft ?? {}
  const drawn = readWidgets({ widgets })
  const read =
    held.base === base &&
    typeof title === 'string' &&
    typeof notes === 'string' &&
    (shared === null || typeof shared === 'string') &&
    drawn
  if (!read) {
    store.removeItem(name)
    return null
  }
  return { name: title, notes, shared_with: shared, widgets: drawn }
}

/** Keeps a draft beside its dashboard, as it is now. */
export function keepDraft(
  id: string | null,
  base: number | null,
  draft: Draft,
  store: Shelf | null = shelf()
): void {
  if (!store) return
  try {
    const kept: Kept = {
      base,
      draft: {
        name: draft.name,
        notes: draft.notes,
        shared_with: draft.shared_with,
        widgets: draft.widgets.map((one) => one.widget ?? one.raw),
      },
    }
    store.setItem(nameOf(id), JSON.stringify(kept))
  } catch {
    // A browser that will not keep it: the draft is the builder's own until the page is gone.
  }
}

/** Forgets the draft kept for a dashboard: it is saved, or it is thrown away. */
export function forgetDraft(id: string | null, store: Shelf | null = shelf()): void {
  try {
    store?.removeItem(nameOf(id))
  } catch {
    // Nothing to forget, or nowhere to forget it.
  }
}

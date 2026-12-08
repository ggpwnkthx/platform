import { useSyncExternalStore } from 'react'

/**
 * What the reader has done of the tour. It is kept in this browser alone — nothing is sent
 * anywhere, and nothing is written to the database — so that it survives a reload, and a
 * change of person, as a page of the tutorial should.
 */
export interface Progress {
  /** The steps that were done. */
  done: string[]
  /** The step being shown; null when the reader is on no step. */
  at: string | null
  /** Whether the coach is open. Closed, it is a button in the corner. */
  open: boolean
}

const key = 'platform.tutorial'
let state: Progress = load()
const listeners = new Set<() => void>()

function load(): Progress {
  // A first visit opens on the cover: the tour is what this site is for.
  const empty: Progress = { done: [], at: null, open: true }
  try {
    const kept = JSON.parse(localStorage.getItem(key) ?? 'null') as Partial<Progress> | null
    if (!kept) return empty
    return {
      done: Array.isArray(kept.done) ? kept.done.filter((id) => typeof id === 'string') : [],
      at: typeof kept.at === 'string' ? kept.at : null,
      open: kept.open === true,
    }
  } catch {
    // A browser that keeps nothing, or something else under this name: the tour starts afresh.
    return empty
  }
}

function save() {
  try {
    localStorage.setItem(key, JSON.stringify(state))
  } catch {
    // Kept in memory alone: the tour goes on, and is forgotten when the page is.
  }
}

export const progress = {
  get: () => state,
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => void listeners.delete(listener)
  },
  set(patch: Partial<Progress>) {
    state = { ...state, ...patch }
    save()
    for (const listener of listeners) listener()
  },
  /** Forgets everything: the tour begins again at its first step. */
  reset() {
    this.set({ done: [], at: null, open: true })
  },
}

export const useProgress = () => useSyncExternalStore(progress.subscribe, progress.get)

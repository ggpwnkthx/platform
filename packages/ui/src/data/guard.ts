import { useBlocker } from '@tanstack/react-router'
import { useRef } from 'react'

/**
 * What the guard holds: the page, and the way past it.
 */
export interface Held {
  status: 'blocked' | 'idle'
  proceed?(): void
  reset?(): void
}

/**
 * The guard: while a change is staged and not written, leaving the page asks first. The
 * document's own reload asks the browser's way; another page of the interface asks here.
 * The address's own state — the sort, the filter, the page — is not leaving, and is never
 * held up.
 *
 * The count of what is staged is held in a reference, and not in a state: the guard asks
 * the question when a navigation happens, and not when the count changes.
 */
export function useGuard() {
  const staged = useRef(0)
  const allowed = useRef(false)
  const blocker = useBlocker({
    shouldBlockFn: ({ current, next }) => {
      // A navigation the reader asked for is not held up.
      if (allowed.current) {
        allowed.current = false
        return false
      }
      return staged.current > 0 && current.pathname !== next.pathname
    },
    enableBeforeUnload: () => staged.current > 0,
    withResolver: true,
  })
  /** The next navigation is let through: the reader has said that it may. */
  const allow = () => {
    allowed.current = true
  }
  /** How many changes are staged, and not written. */
  const setStaged = (count: number) => {
    staged.current = count
  }
  return { allow, blocker: blocker as Held, setStaged }
}
